'use client';

import {
  IndianPincodeSchema,
  type FulfillmentType,
  type PaymentMethod,
} from '@paramkirana/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { PhoneOtpModal } from '@/components/auth/PhoneOtpModal';
import { apiClient, isApiError } from '@/lib/api-client';
import type { CustomerAddressView, StorefrontProfile } from '@/lib/api-types';
import {
  clampFulfillmentType,
  clearStoreCart,
  computeLocalCartTotals,
  createEmptyCart,
  readStoreCart,
  setCartFulfillmentType,
  type StoredCartState,
  writeStoreCart,
} from '@/lib/cart-storage';
import { formatInrFromPaise, formatMeasureLabel } from '@/lib/formatters';
import { type SupportedLocale, createTranslator, normalizeLocale } from '@/lib/i18n';
import {
  getOrCreateDeviceId,
  readStoredSession,
  refreshStoredSession,
  type StoredAuthSession,
} from '@/lib/session-storage';
import type { ValidatedCartResponse } from '@/lib/api-types';
import { toUpsertCartInput } from '@/lib/cart-storage';

export interface CheckoutClientProps {
  profile: StorefrontProfile;
}

export function CheckoutClient({ profile }: CheckoutClientProps) {
  const router = useRouter();
  const [locale, setLocale] = useState<SupportedLocale>(() =>
    normalizeLocale(profile.defaultLanguage),
  );
  const tr = createTranslator(locale);

  const defaultFulfillment = clampFulfillmentType('PICKUP', profile.deliveryRules);
  const [cart, setCart] = useState<StoredCartState>(() =>
    createEmptyCart(profile.slug, defaultFulfillment),
  );
  const [cartLoaded, setCartLoaded] = useState(false);

  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddressView[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('NEW');

  const [addressLabel, setAddressLabel] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState(profile.pincode);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [saveAddressForLater, setSaveAddressForLater] = useState(true);
  const [serverCart, setServerCart] = useState<ValidatedCartResponse | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [customerNote, setCustomerNote] = useState('');

  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [pendingOrderAfterAuth, setPendingOrderAfterAuth] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Hydrate cart and auth session on mount.
  useEffect(() => {
    const storedCart = readStoreCart(profile.slug, defaultFulfillment);
    const clamped = clampFulfillmentType(storedCart.fulfillmentType, profile.deliveryRules);
    setCart({ ...storedCart, fulfillmentType: clamped });
    setCartLoaded(true);

    const storedSession = readStoredSession();
    setSession(storedSession);
  }, [profile.slug, profile.deliveryRules, defaultFulfillment]);

  // Fetch saved customer addresses when authenticated.
  useEffect(() => {
    if (!session) {
      setSavedAddresses([]);
      return;
    }
    let cancelled = false;

    const loadAddresses = async (token: string) => {
      try {
        const res = await apiClient.listCustomerAddresses({ accessToken: token });
        if (!cancelled) {
          setSavedAddresses(res.addresses);
          const defaultAddr = res.addresses.find((a) => a.isDefault) ?? res.addresses[0];
          if (defaultAddr && addressLine.trim() === '' && landmark.trim() === '') {
            setSelectedAddressId(defaultAddr.id);
          }
        }
      } catch (error) {
        if (isApiError(error) && error.status === 401) {
          const refreshed = await refreshStoredSession();
          if (refreshed && !cancelled) {
            setSession(refreshed);
            try {
              const retryRes = await apiClient.listCustomerAddresses({
                accessToken: refreshed.accessToken,
              });
              if (!cancelled) {
                setSavedAddresses(retryRes.addresses);
                const defaultAddr =
                  retryRes.addresses.find((a) => a.isDefault) ?? retryRes.addresses[0];
                if (defaultAddr && addressLine.trim() === '' && landmark.trim() === '') {
                  setSelectedAddressId(defaultAddr.id);
                }
              }
            } catch {
              // Ignore secondary load failure; user can still enter new address.
            }
          }
        }
      }
    };

    void loadAddresses(session.accessToken);
    return () => {
      cancelled = true;
    };
  }, [session, addressLine, landmark]);

  // Server-side cart validation (PUT /api/v1/storefront/:slug/cart) to verify live prices & stock before OTP.
  useEffect(() => {
    if (!cartLoaded || cart.items.length === 0) {
      setServerCart(null);
      return;
    }
    const controller = new AbortController();
    const deviceToken = getOrCreateDeviceId();

    apiClient
      .upsertCart(profile.slug, toUpsertCartInput(cart), {
        accessToken: session?.accessToken,
        cartSessionToken: deviceToken,
        signal: controller.signal,
      })
      .then((validated) => {
        if (!controller.signal.aborted) {
          setServerCart(validated);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (isApiError(error) && (error.status === 400 || error.status === 409)) {
          setErrorMessage(error.message);
        }
      });

    return () => {
      controller.abort();
    };
  }, [cartLoaded, cart, profile.slug, session?.accessToken]);

  const totals = useMemo(
    () =>
      serverCart ??
      computeLocalCartTotals(cart.items, profile.deliveryRules, cart.fulfillmentType),
    [serverCart, cart.items, profile.deliveryRules, cart.fulfillmentType],
  );

  const handleFulfillmentChange = (nextFulfillment: FulfillmentType) => {
    const clamped = clampFulfillmentType(nextFulfillment, profile.deliveryRules);
    const updated = setCartFulfillmentType(cart, clamped);
    setCart(updated);
    writeStoreCart(updated);
    setErrorMessage(null);
  };

  const handleCaptureGps = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(tr('checkout.gpsFailed'));
      return;
    }
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsCoords({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
        setIsCapturingGps(false);
      },
      () => {
        setGpsError(tr('checkout.gpsFailed'));
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const resolveDeliveryAddressPayload = () => {
    if (cart.fulfillmentType !== 'DELIVERY') {
      return { ok: true as const, deliveryAddress: undefined };
    }

    let resolved: {
      label: string;
      addressLine: string;
      landmark: string;
      pincode: string;
      lat?: number;
      lng?: number;
    };

    if (selectedAddressId !== 'NEW') {
      const found = savedAddresses.find((entry) => entry.id === selectedAddressId);
      if (!found) {
        return { ok: false as const, error: tr('checkout.addressValidationError') };
      }
      resolved = {
        label: found.label,
        addressLine: found.addressLine,
        landmark: found.landmark,
        pincode: found.pincode,
        ...(found.lat !== null && found.lng !== null ? { lat: found.lat, lng: found.lng } : {}),
      };
    } else {
      const cleanLine = addressLine.trim();
      const cleanLandmark = landmark.trim();
      const cleanPincode = pincode.trim();
      if (
        cleanLine.length < 4 ||
        cleanLandmark.length < 2 ||
        !IndianPincodeSchema.safeParse(cleanPincode).success
      ) {
        return { ok: false as const, error: tr('checkout.addressValidationError') };
      }
      resolved = {
        label: addressLabel.trim() || tr('checkout.defaultAddressLabel'),
        addressLine: cleanLine,
        landmark: cleanLandmark,
        pincode: cleanPincode,
        ...(gpsCoords ? { lat: gpsCoords.lat, lng: gpsCoords.lng } : {}),
      };
    }

    const serviceablePincodes = Array.from(
      new Set([profile.pincode, ...profile.deliveryRules.deliveryPincodes]),
    );
    if (!serviceablePincodes.includes(resolved.pincode)) {
      return {
        ok: false as const,
        error: tr('checkout.pincodeUnsupported', { pincodes: serviceablePincodes.join(', ') }),
      };
    }

    return { ok: true as const, deliveryAddress: resolved };
  };

  const executePlaceOrder = async (activeSession: StoredAuthSession) => {
    setErrorMessage(null);

    if (cart.items.length === 0) {
      return;
    }

    if (cart.fulfillmentType === 'DELIVERY' && totals.shortfallForMinOrderPaise > 0) {
      setErrorMessage(
        tr('storefront.cart.minOrderShortfall', {
          amount: formatInrFromPaise(totals.shortfallForMinOrderPaise),
          minOrder: formatInrFromPaise(totals.minOrderPaise),
        }),
      );
      return;
    }

    const addressCheck = resolveDeliveryAddressPayload();
    if (!addressCheck.ok) {
      setErrorMessage(addressCheck.error);
      return;
    }

    setIsPlacingOrder(true);
    try {
      const payload = {
        fulfillmentType: cart.fulfillmentType,
        paymentMethod,
        items: cart.items.map((item) => ({
          storeProductId: item.storeProductId,
          quantity: item.quantity,
          ...(item.selectedWeightGrams !== null
            ? { selectedWeightGrams: item.selectedWeightGrams }
            : {}),
        })),
        ...(addressCheck.deliveryAddress ? { deliveryAddress: addressCheck.deliveryAddress } : {}),
        ...(customerNote.trim().length > 0 ? { customerNote: customerNote.trim() } : {}),
      };

      const submitWithToken = async (token: string) => {
        if (
          cart.fulfillmentType === 'DELIVERY' &&
          selectedAddressId === 'NEW' &&
          saveAddressForLater &&
          addressCheck.deliveryAddress
        ) {
          await apiClient
            .createCustomerAddress(
              {
                ...addressCheck.deliveryAddress,
                isDefault: savedAddresses.length === 0,
              },
              { accessToken: token },
            )
            .catch(() => undefined);
        }

        return apiClient.placeOrder(profile.slug, payload, { accessToken: token });
      };

      let created: Awaited<ReturnType<typeof apiClient.placeOrder>>;
      try {
        created = await submitWithToken(activeSession.accessToken);
      } catch (error) {
        if (isApiError(error) && error.status === 401) {
          const refreshed = await refreshStoredSession();
          if (!refreshed) {
            setSession(null);
            setIsOtpModalOpen(true);
            setPendingOrderAfterAuth(true);
            return;
          }
          setSession(refreshed);
          created = await submitWithToken(refreshed.accessToken);
        } else {
          throw error;
        }
      }

      clearStoreCart(profile.slug, cart.fulfillmentType);
      router.replace(`/${profile.slug}/orders/${created.order.id}`);
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handlePlaceOrderClick = () => {
    setErrorMessage(null);
    if (!profile.isOpenNow) {
      setErrorMessage(tr('storefront.cart.storeClosedWarning'));
      return;
    }
    if (cart.fulfillmentType === 'DELIVERY' && totals.shortfallForMinOrderPaise > 0) {
      setErrorMessage(
        tr('storefront.cart.minOrderShortfall', {
          amount: formatInrFromPaise(totals.shortfallForMinOrderPaise),
          minOrder: formatInrFromPaise(totals.minOrderPaise),
        }),
      );
      return;
    }

    const addressCheck = resolveDeliveryAddressPayload();
    if (!addressCheck.ok) {
      setErrorMessage(addressCheck.error);
      return;
    }

    if (!session) {
      setPendingOrderAfterAuth(true);
      setIsOtpModalOpen(true);
      return;
    }

    void executePlaceOrder(session);
  };

  if (!cartLoaded) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8">
        <p className="rounded-2xl border border-store-border bg-white p-6 text-center text-sm text-store-text-muted shadow-sm">
          {tr('app.loading')}
        </p>
      </main>
    );
  }

  if (cart.items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8">
        <div className="rounded-2xl border border-store-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-store-text">{tr('checkout.emptyTitle')}</h1>
          <p className="mt-2 text-sm text-store-text-muted">
            {tr('checkout.emptyBody', { storeName: profile.name })}
          </p>
          <Link
            href={`/${profile.slug}`}
            className="mt-5 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-store-primary px-6 text-sm font-bold text-store-primary-fg hover:bg-store-accent"
          >
            {tr('checkout.backToStore', { storeName: profile.name })}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/${profile.slug}`}
          className="inline-flex min-h-[48px] items-center text-sm font-semibold text-store-accent underline-offset-2 hover:underline"
        >
          ← {tr('checkout.backToStore', { storeName: profile.name })}
        </Link>

        <div
          role="group"
          aria-label={tr('app.language.switchLabel')}
          className="inline-flex rounded-lg border border-store-border bg-white p-0.5"
        >
          <button
            type="button"
            onClick={() => setLocale('en')}
            aria-pressed={locale === 'en'}
            className={
              locale === 'en'
                ? 'min-h-[48px] rounded-md bg-store-primary px-3 text-xs font-semibold text-store-primary-fg'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-store-text'
            }
          >
            {tr('app.language.en')}
          </button>
          <button
            type="button"
            onClick={() => setLocale('kn')}
            aria-pressed={locale === 'kn'}
            className={
              locale === 'kn'
                ? 'min-h-[48px] rounded-md bg-store-primary px-3 text-xs font-semibold text-store-primary-fg'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-store-text'
            }
          >
            {tr('app.language.kn')}
          </button>
        </div>
      </div>

      <header>
        <h1 className="text-2xl font-bold text-store-text">{tr('checkout.title')}</h1>
        {session ? (
          <p className="mt-1 text-xs font-medium text-store-text-muted">
            {tr('checkout.signedInAs', { phoneMasked: session.user.phoneMasked })}
          </p>
        ) : null}
      </header>

      {!profile.isOpenNow ? (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          {tr('storefront.cart.storeClosedWarning')}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Step 1: Fulfillment (Pickup first-class) */}
      <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-store-text">{tr('checkout.fulfillmentTitle')}</h2>
        <div
          role="group"
          aria-label={tr('storefront.fulfillment.groupLabel')}
          className={
            profile.deliveryRules.supportsPickup && profile.deliveryRules.supportsDelivery
              ? 'mt-3 grid grid-cols-2 gap-2.5'
              : 'mt-3 grid grid-cols-1 gap-2.5'
          }
        >
          {profile.deliveryRules.supportsPickup ? (
            <button
              type="button"
              aria-pressed={cart.fulfillmentType === 'PICKUP'}
              onClick={() => handleFulfillmentChange('PICKUP')}
              className={
                cart.fulfillmentType === 'PICKUP'
                  ? 'flex min-h-[56px] flex-col items-start justify-center rounded-xl border-2 border-store-primary bg-store-surface px-4 py-2 text-left'
                  : 'flex min-h-[56px] flex-col items-start justify-center rounded-xl border border-store-border bg-white px-4 py-2 text-left'
              }
            >
              <span className="text-sm font-bold text-store-text">
                {tr('storefront.fulfillment.pickup')}
              </span>
              <span className="text-xs text-store-accent">
                {tr('storefront.fulfillment.pickupFree')}
              </span>
            </button>
          ) : null}

          {profile.deliveryRules.supportsDelivery ? (
            <button
              type="button"
              aria-pressed={cart.fulfillmentType === 'DELIVERY'}
              onClick={() => handleFulfillmentChange('DELIVERY')}
              className={
                cart.fulfillmentType === 'DELIVERY'
                  ? 'flex min-h-[56px] flex-col items-start justify-center rounded-xl border-2 border-store-primary bg-store-surface px-4 py-2 text-left'
                  : 'flex min-h-[56px] flex-col items-start justify-center rounded-xl border border-store-border bg-white px-4 py-2 text-left'
              }
            >
              <span className="text-sm font-bold text-store-text">
                {tr('storefront.fulfillment.delivery')}
              </span>
              <span className="text-xs text-store-text-muted">
                {profile.deliveryRules.deliveryFeePaise === 0
                  ? tr('storefront.fulfillment.freeDelivery')
                  : tr('storefront.fulfillment.deliveryFee', {
                      fee: formatInrFromPaise(profile.deliveryRules.deliveryFeePaise),
                    })}
              </span>
            </button>
          ) : null}
        </div>

        {cart.fulfillmentType === 'PICKUP' ? (
          <p className="mt-3 rounded-xl bg-store-surface px-3.5 py-2.5 text-xs text-store-text">
            {tr('checkout.pickupSummary', {
              address: `${profile.addressLine}${profile.landmark ? `, ${profile.landmark}` : ''}, ${profile.city} ${profile.pincode}`,
            })}
          </p>
        ) : (
          <div className="mt-4 space-y-3 border-t border-store-border pt-4">
            <h3 className="text-sm font-bold text-store-text">{tr('checkout.deliveryTitle')}</h3>

            {savedAddresses.length > 0 ? (
              <div className="space-y-2">
                {savedAddresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={
                      selectedAddressId === addr.id
                        ? 'flex cursor-pointer items-start gap-3 rounded-xl border-2 border-store-primary bg-store-surface p-3'
                        : 'flex cursor-pointer items-start gap-3 rounded-xl border border-store-border bg-white p-3'
                    }
                  >
                    <input
                      type="radio"
                      name="delivery-address"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1 h-4 w-4 accent-emerald-700"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-store-text">{addr.label}</p>
                      <p className="text-store-text">{addr.addressLine}</p>
                      <p className="text-store-text-muted">
                        {addr.landmark} — {addr.pincode}
                      </p>
                    </div>
                  </label>
                ))}

                <button
                  type="button"
                  onClick={() => setSelectedAddressId('NEW')}
                  className="inline-flex min-h-[48px] items-center text-xs font-semibold text-store-accent underline underline-offset-2"
                >
                  + {tr('checkout.useNewAddress')}
                </button>
              </div>
            ) : null}

            {selectedAddressId === 'NEW' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="checkout-addr-label"
                      className="block text-xs font-semibold text-store-text"
                    >
                      {tr('checkout.addressLabel')}
                    </label>
                    <input
                      id="checkout-addr-label"
                      type="text"
                      maxLength={40}
                      value={addressLabel}
                      onChange={(event) => setAddressLabel(event.target.value)}
                      className="mt-1 min-h-[48px] w-full rounded-xl border border-store-border px-3 text-sm text-store-text"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-pincode"
                      className="block text-xs font-semibold text-store-text"
                    >
                      {tr('checkout.pincodeLabel')}
                    </label>
                    <input
                      id="checkout-pincode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={(event) =>
                        setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder={tr('checkout.pincodePlaceholder')}
                      className="mt-1 min-h-[48px] w-full rounded-xl border border-store-border px-3 text-sm text-store-text"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="checkout-address-line"
                    className="block text-xs font-semibold text-store-text"
                  >
                    {tr('checkout.addressLineLabel')}
                  </label>
                  <input
                    id="checkout-address-line"
                    type="text"
                    maxLength={240}
                    value={addressLine}
                    onChange={(event) => setAddressLine(event.target.value)}
                    placeholder={tr('checkout.addressLinePlaceholder')}
                    className="mt-1 min-h-[48px] w-full rounded-xl border border-store-border px-3 text-sm text-store-text"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-landmark"
                    className="block text-xs font-semibold text-store-text"
                  >
                    {tr('checkout.landmarkLabel')}
                  </label>
                  <input
                    id="checkout-landmark"
                    type="text"
                    maxLength={140}
                    value={landmark}
                    onChange={(event) => setLandmark(event.target.value)}
                    placeholder={tr('checkout.landmarkPlaceholder')}
                    className="mt-1 min-h-[48px] w-full rounded-xl border border-store-border px-3 text-sm text-store-text"
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isCapturingGps}
                    onClick={handleCaptureGps}
                    className="inline-flex min-h-[48px] items-center rounded-xl border border-store-border bg-store-surface px-4 text-xs font-semibold text-store-text hover:bg-white"
                  >
                    {isCapturingGps ? tr('checkout.gpsCapturing') : tr('checkout.useGps')}
                  </button>
                  {gpsCoords ? (
                    <span className="text-xs font-medium text-store-accent">
                      {tr('checkout.gpsCaptured', {
                        lat: gpsCoords.lat,
                        lng: gpsCoords.lng,
                      })}
                    </span>
                  ) : null}
                </div>

                {gpsError ? <p className="text-xs text-amber-800">{gpsError}</p> : null}

                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 py-1 text-xs text-store-text">
                  <input
                    type="checkbox"
                    checked={saveAddressForLater}
                    onChange={(event) => setSaveAddressForLater(event.target.checked)}
                    className="h-5 w-5 accent-emerald-700"
                  />
                  <span>{tr('checkout.saveAddressForLater')}</span>
                </label>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Step 2: Direct Payment Method */}
      <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-store-text">{tr('checkout.paymentTitle')}</h2>
        <div
          className={
            profile.upi.upiId
              ? 'mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2'
              : 'mt-3 grid grid-cols-1 gap-2.5'
          }
        >
          <button
            type="button"
            aria-pressed={paymentMethod === 'CASH'}
            onClick={() => setPaymentMethod('CASH')}
            className={
              paymentMethod === 'CASH'
                ? 'flex min-h-[52px] items-center justify-center rounded-xl border-2 border-store-primary bg-store-surface px-4 text-sm font-bold text-store-text'
                : 'flex min-h-[52px] items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-semibold text-store-text'
            }
          >
            {tr('checkout.paymentCash')}
          </button>

          {profile.upi.upiId ? (
            <button
              type="button"
              aria-pressed={paymentMethod === 'UPI_DIRECT'}
              onClick={() => setPaymentMethod('UPI_DIRECT')}
              className={
                paymentMethod === 'UPI_DIRECT'
                  ? 'flex min-h-[52px] items-center justify-center rounded-xl border-2 border-store-primary bg-store-surface px-4 text-sm font-bold text-store-text'
                  : 'flex min-h-[52px] items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-semibold text-store-text'
              }
            >
              {tr('checkout.paymentUpi')}
            </button>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-store-text-muted">{tr('payment.noOnlineRequired')}</p>
      </section>

      {/* Optional Note */}
      <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
        <label htmlFor="checkout-note" className="block text-sm font-bold text-store-text">
          {tr('checkout.noteLabel')}
        </label>
        <textarea
          id="checkout-note"
          rows={2}
          maxLength={240}
          value={customerNote}
          onChange={(event) => setCustomerNote(event.target.value)}
          placeholder={tr('checkout.notePlaceholder')}
          className="mt-2 w-full rounded-xl border border-store-border px-3.5 py-2.5 text-sm text-store-text"
        />
      </section>

      {/* Order Summary */}
      <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-store-text">{tr('checkout.orderSummary')}</h2>
        <ul className="mt-3 divide-y divide-store-border/60 text-sm">
          {cart.items.map((item) => {
            const name = locale === 'kn' && item.nameKn ? item.nameKn : item.nameEn;
            const variant =
              item.selectedWeightGrams !== null
                ? formatMeasureLabel(
                    item.selectedWeightGrams,
                    item.unitType === 'LOOSE_VOLUME' ? 'VOLUME' : 'WEIGHT',
                    locale,
                  )
                : item.netQuantityLabel;
            return (
              <li key={item.lineKey} className="flex justify-between gap-3 py-2">
                <span className="text-store-text">
                  {name}
                  {variant ? ` (${variant})` : ''} × {item.quantity}
                </span>
                <span className="shrink-0 font-semibold text-store-text">
                  {formatInrFromPaise(item.unitPricePaise * item.quantity)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 space-y-1.5 border-t border-store-border pt-3 text-sm">
          <div className="flex justify-between text-store-text-muted">
            <span>{tr('storefront.cart.subtotal')}</span>
            <span>{formatInrFromPaise(totals.subtotalPaise)}</span>
          </div>
          <div className="flex justify-between text-store-text-muted">
            <span>{tr('storefront.cart.deliveryFee')}</span>
            <span>
              {totals.deliveryFeePaise === 0
                ? tr('storefront.cart.deliveryFree')
                : formatInrFromPaise(totals.deliveryFeePaise)}
            </span>
          </div>
          <div className="flex justify-between border-t border-store-border pt-2 text-base font-bold text-store-text">
            <span>{tr('storefront.cart.total')}</span>
            <span>{formatInrFromPaise(totals.totalPaise)}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={isPlacingOrder || cart.items.length === 0 || !profile.isOpenNow}
          onClick={handlePlaceOrderClick}
          className="mt-5 flex min-h-[52px] w-full items-center justify-center rounded-xl bg-store-primary px-5 text-base font-bold text-store-primary-fg hover:bg-store-accent disabled:opacity-60"
        >
          {isPlacingOrder
            ? tr('checkout.placingOrder')
            : session
              ? tr('checkout.placeOrderCta', { total: formatInrFromPaise(totals.totalPaise) })
              : tr('checkout.verifyAndOrderCta', {
                  total: formatInrFromPaise(totals.totalPaise),
                })}
        </button>
      </section>

      <PhoneOtpModal
        isOpen={isOtpModalOpen}
        locale={locale}
        purpose="CHECKOUT"
        roleHint="CUSTOMER"
        onClose={() => {
          setIsOtpModalOpen(false);
          setPendingOrderAfterAuth(false);
        }}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setIsOtpModalOpen(false);
          if (pendingOrderAfterAuth) {
            setPendingOrderAfterAuth(false);
            void executePlaceOrder(newSession);
          }
        }}
      />
    </main>
  );
}
