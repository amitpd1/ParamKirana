'use client';

import { IndianPincodeSchema, type OrderStatus } from '@paramkirana/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { PhoneOtpModal } from '@/components/auth/PhoneOtpModal';
import { apiClient, isApiError } from '@/lib/api-client';
import type { CustomerAddressView, CustomerOrderSummary } from '@/lib/api-types';
import { createEmptyCart, upsertCartItem, writeStoreCart } from '@/lib/cart-storage';
import { formatInrFromPaise, formatIstDateTime } from '@/lib/formatters';
import { type MessageKey, type SupportedLocale, createTranslator, t } from '@/lib/i18n';
import {
  clearStoredSession,
  readStoredSession,
  runWithAuthRetry,
  type StoredAuthSession,
} from '@/lib/session-storage';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus-trap';

function getOrderStatusKey(status: OrderStatus): MessageKey {
  switch (status) {
    case 'PLACED':
      return 'order.status.PLACED';
    case 'ACCEPTED':
      return 'order.status.ACCEPTED';
    case 'READY':
      return 'order.status.READY';
    case 'OUT_FOR_DELIVERY':
      return 'order.status.OUT_FOR_DELIVERY';
    case 'DELIVERED':
      return 'order.status.DELIVERED';
    case 'REJECTED':
      return 'order.status.REJECTED';
    case 'DECLINED_TIMEOUT':
      return 'order.status.DECLINED_TIMEOUT';
    case 'CANCELLED':
      return 'order.status.CANCELLED';
  }
}

export function AccountClient() {
  const router = useRouter();
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const localeRef = useRef<SupportedLocale>(locale);
  localeRef.current = locale;
  const tr = createTranslator(locale);

  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddressView[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newAddressLine, setNewAddressLine] = useState('');
  const [newLandmark, setNewLandmark] = useState('');
  const [newPincode, setNewPincode] = useState('');
  const [isSavingAddress, setIsSavingAddress] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const deleteDialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(isDeleteDialogOpen, deleteDialogRef, () => setIsDeleteDialogOpen(false));

  useEffect(() => {
    setSession(readStoredSession());
    setHydrated(true);
  }, []);

  const loadAccountData = useCallback(async (activeSession: StoredAuthSession) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await runWithAuthRetry(
        activeSession,
        async (token) => {
          const [ordersRes, addrRes] = await Promise.all([
            apiClient.listCustomerOrders({ limit: 20 }, { accessToken: token }),
            apiClient.listCustomerAddresses({ accessToken: token }),
          ]);
          return { ordersRes, addrRes };
        },
        setSession,
      );
      setOrders(data.ordersRes.orders);
      setAddresses(data.addrRes.addresses);
    } catch (error) {
      setErrorMessage(
        isApiError(error) ? error.message : t(localeRef.current, 'error.network'),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hydrated && session) {
      void loadAccountData(session);
    }
  }, [hydrated, session, loadAccountData]);

  const handleSignOut = async () => {
    if (session) {
      await runWithAuthRetry(
        session,
        (token) =>
          apiClient.logout({ refreshToken: session.refreshToken }, { accessToken: token }),
        undefined,
      ).catch(() => undefined);
    }
    clearStoredSession();
    setSession(null);
    setOrders([]);
    setAddresses([]);
  };

  const handleReorder = async (order: CustomerOrderSummary) => {
    if (!session || reorderingOrderId) {
      return;
    }
    setReorderingOrderId(order.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await runWithAuthRetry(
        session,
        (token) => apiClient.reorderCustomerOrder(order.id, { accessToken: token }),
        setSession,
      );
      if (res.availableItems.length === 0) {
        setStatusMessage(tr('storefront.reorder.noneAvailable'));
        return;
      }

      let cart = createEmptyCart(res.storeSlug, res.fulfillmentType);
      for (const item of res.availableItems) {
        cart = upsertCartItem(
          cart,
          {
            storeProductId: item.storeProductId,
            nameEn: item.nameEn,
            nameKn: item.nameKn,
            imageUrl: null,
            unitType: item.selectedWeightGrams !== null ? 'LOOSE_WEIGHT' : 'PACKED',
            packSizeLabel: null,
            netQuantityLabel: null,
            unitPricePaise: item.currentUnitPricePaise,
            mrpPaise: item.currentUnitPricePaise,
            selectedWeightGrams: item.selectedWeightGrams,
          },
          item.quantity,
        );
      }
      writeStoreCart(cart);
      router.push(`/${res.storeSlug}/checkout`);
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setReorderingOrderId(null);
    }
  };

  const handleAddAddress = async (event: FormEvent) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    setErrorMessage(null);
    const cleanLine = newAddressLine.trim();
    const cleanLandmark = newLandmark.trim();
    const cleanPincode = newPincode.trim();
    if (
      cleanLine.length < 4 ||
      cleanLandmark.length < 2 ||
      !IndianPincodeSchema.safeParse(cleanPincode).success
    ) {
      setErrorMessage(tr('checkout.addressValidationError'));
      return;
    }

    setIsSavingAddress(true);
    try {
      const res = await runWithAuthRetry(
        session,
        (token) =>
          apiClient.createCustomerAddress(
            {
              label: newLabel.trim() || tr('checkout.defaultAddressLabel'),
              addressLine: cleanLine,
              landmark: cleanLandmark,
              pincode: cleanPincode,
              isDefault: addresses.length === 0,
            },
            { accessToken: token },
          ),
        setSession,
      );
      setAddresses((prev) => [res.address, ...prev]);
      setNewAddressLine('');
      setNewLandmark('');
      setNewPincode('');
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!session) {
      return;
    }
    setErrorMessage(null);
    try {
      await runWithAuthRetry(
        session,
        (token) => apiClient.deleteCustomerAddress(addressId, { accessToken: token }),
        setSession,
      );
      setAddresses((prev) => prev.filter((addr) => addr.id !== addressId));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    }
  };

  const handleExportData = async () => {
    if (!session || isExporting) {
      return;
    }
    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const exported = await runWithAuthRetry(
        session,
        (token) => apiClient.exportMyData({ accessToken: token }),
        setSession,
      );
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `paramkirana-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setStatusMessage(tr('account.exportSuccess'));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!session || isDeletingAccount) {
      return;
    }
    setIsDeletingAccount(true);
    setErrorMessage(null);
    try {
      await runWithAuthRetry(
        session,
        (token) => apiClient.deleteMyAccount({ accessToken: token }),
        setSession,
      );
      clearStoredSession();
      setIsDeleteDialogOpen(false);
      setSession(null);
      setOrders([]);
      setAddresses([]);
      setStatusMessage(tr('account.deletedNotice'));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/stores"
          className="inline-flex min-h-[48px] items-center text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline"
        >
          ← {tr('app.browseStores')}
        </Link>

        <div
          role="group"
          aria-label={tr('app.language.switchLabel')}
          className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
        >
          <button
            type="button"
            onClick={() => setLocale('en')}
            aria-pressed={locale === 'en'}
            className={
              locale === 'en'
                ? 'min-h-[48px] rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-slate-800'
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
                ? 'min-h-[48px] rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-slate-800'
            }
          >
            {tr('app.language.kn')}
          </button>
        </div>
      </div>

      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr('account.title')}</h1>
          {session ? (
            <p className="mt-1 text-xs font-medium text-slate-600">
              {tr('account.signedInLabel', { phoneMasked: session.user.phoneMasked })}
            </p>
          ) : null}
        </div>
        {session ? (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100"
          >
            {tr('account.signOutCta')}
          </button>
        ) : null}
      </header>

      {statusMessage ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          {statusMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </p>
      ) : null}

      {hydrated && !session ? (
        <section className="space-y-3">
          <p className="text-sm text-slate-700">{tr('account.signInPrompt')}</p>
          <PhoneOtpModal
            isOpen
            inline
            locale={locale}
            purpose="LOGIN"
            roleHint="CUSTOMER"
            onAuthenticated={(newSession) => {
              setStatusMessage(null);
              setSession(newSession);
            }}
          />
        </section>
      ) : session ? (
        <>
          {/* Past Orders + 1-Tap Reorder */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">{tr('account.ordersTitle')}</h2>
            {isLoading && orders.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">{tr('app.loading')}</p>
            ) : orders.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">{tr('account.ordersEmpty')}</p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-200">
                {orders.map((order) => (
                  <li key={order.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {order.store.name} · {order.orderNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {formatIstDateTime(order.placedAt)} ·{' '}
                          {tr('storefront.catalog.itemCount', { count: order.itemCount })} ·{' '}
                          {formatInrFromPaise(order.totalPaise)}
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
                        {tr(getOrderStatusKey(order.status))}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/${order.store.slug}/orders/${order.id}`}
                        className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                      >
                        {tr('account.viewOrder')}
                      </Link>
                      <button
                        type="button"
                        disabled={reorderingOrderId === order.id}
                        onClick={() => void handleReorder(order)}
                        className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {reorderingOrderId === order.id
                          ? tr('account.reordering')
                          : tr('account.reorderCta')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Saved Addresses */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">{tr('account.addressesTitle')}</h2>
            {addresses.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">{tr('account.addressesEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {addresses.map((addr) => (
                  <li
                    key={addr.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="text-xs">
                      <p className="font-bold text-slate-900">{addr.label}</p>
                      <p className="text-slate-800">{addr.addressLine}</p>
                      <p className="text-slate-600">
                        {addr.landmark} — {addr.pincode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAddress(addr.id)}
                      className="inline-flex min-h-[48px] items-center rounded-xl border border-rose-200 px-3.5 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                    >
                      {tr('account.deleteAddressCta')}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={(event) => void handleAddAddress(event)}
              className="mt-4 space-y-3 border-t border-slate-200 pt-4"
            >
              <h3 className="text-sm font-bold text-slate-900">{tr('checkout.addNewAddress')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  maxLength={40}
                  value={newLabel}
                  onChange={(event) => setNewLabel(event.target.value)}
                  placeholder={tr('checkout.addressLabel')}
                  aria-label={tr('checkout.addressLabel')}
                  className="min-h-[48px] rounded-xl border border-slate-300 px-3 text-sm"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPincode}
                  onChange={(event) =>
                    setNewPincode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder={tr('checkout.pincodeLabel')}
                  aria-label={tr('checkout.pincodeLabel')}
                  className="min-h-[48px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <input
                type="text"
                maxLength={240}
                value={newAddressLine}
                onChange={(event) => setNewAddressLine(event.target.value)}
                placeholder={tr('checkout.addressLinePlaceholder')}
                aria-label={tr('checkout.addressLineLabel')}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <input
                type="text"
                maxLength={140}
                value={newLandmark}
                onChange={(event) => setNewLandmark(event.target.value)}
                placeholder={tr('checkout.landmarkPlaceholder')}
                aria-label={tr('checkout.landmarkLabel')}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={isSavingAddress}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {tr('account.addAddressCta')}
              </button>
            </form>
          </section>

          {/* DPDP Privacy Controls */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">{tr('account.privacyTitle')}</h2>
            <p className="mt-1.5 text-sm text-slate-600">{tr('account.privacyBody')}</p>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExportData()}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-700 bg-emerald-50 px-5 text-sm font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
              >
                {isExporting ? tr('account.exporting') : tr('account.exportCta')}
              </button>

              <button
                type="button"
                onClick={() => setIsDeleteDialogOpen(true)}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-rose-300 bg-rose-50 px-5 text-sm font-bold text-rose-800 hover:bg-rose-100"
              >
                {tr('account.deleteCta')}
              </button>
            </div>
          </section>
        </>
      ) : null}

      {isDeleteDialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsDeleteDialogOpen(false);
            }
          }}
        >
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dpdp-delete-title"
            className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl focus:outline-none sm:rounded-2xl"
          >
            <h2 id="dpdp-delete-title" className="text-lg font-bold text-slate-900">
              {tr('account.deleteDialogTitle')}
            </h2>
            <p className="mt-2 text-sm text-slate-700">{tr('account.deleteDialogBody')}</p>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row-reverse">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => void handleConfirmDeleteAccount()}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {isDeletingAccount ? tr('account.deleting') : tr('account.deleteConfirmCta')}
              </button>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteDialogOpen(false)}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                {tr('account.deleteCancelCta')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
