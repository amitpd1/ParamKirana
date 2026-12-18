'use client';

import type { OrderStatus } from '@paramkirana/shared';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhoneOtpModal } from '@/components/auth/PhoneOtpModal';
import { apiClient, isApiError } from '@/lib/api-client';
import type {
  CustomerOrderDetail,
  RealtimeOrderItemsUpdatedEvent,
  RealtimeOrderStatusChangedEvent,
  StorefrontProfile,
} from '@/lib/api-types';
import { formatInrFromPaise, formatIstDateTime, formatMeasureLabel } from '@/lib/formatters';
import { type MessageKey, type SupportedLocale, createTranslator, normalizeLocale, t } from '@/lib/i18n';
import {
  buildOrderStepper,
  canCustomerCancelOrder,
  extractAddressSnapshot,
  formatUpiIntentUri,
  isOrderTerminalStatus,
} from '@/lib/order-helpers';
import {
  readStoredSession,
  refreshStoredSession,
  runWithAuthRetry,
  type StoredAuthSession,
} from '@/lib/session-storage';
import { buildTelHref, buildWhatsAppHref } from '@/lib/storefront-data';
import { useRealtimeSocket } from '@/lib/use-realtime-socket';
import { UpiPaymentCard } from './UpiPaymentCard';

const POLL_FALLBACK_INTERVAL_MS = 15_000;

export interface OrderStatusClientProps {
  profile: StorefrontProfile;
  orderId: string;
}

function getStatusMessageKey(status: OrderStatus): MessageKey {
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

export function OrderStatusClient({ profile, orderId }: OrderStatusClientProps) {
  const [locale, setLocale] = useState<SupportedLocale>(() =>
    normalizeLocale(profile.defaultLanguage),
  );
  const localeRef = useRef<SupportedLocale>(locale);
  localeRef.current = locale;
  const tr = createTranslator(locale);

  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);

  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [liveItemsEditedNotice, setLiveItemsEditedNotice] = useState(false);
  const isFetchingRef = useRef(false);

  useEffect(() => {
    setSession(readStoredSession());
    setSessionHydrated(true);
  }, []);

  const fetchOrder = useCallback(
    async (activeSession: StoredAuthSession, silent = false) => {
      if (isFetchingRef.current) {
        return;
      }
      isFetchingRef.current = true;
      if (!silent) {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const response = await runWithAuthRetry(
          activeSession,
          (token) => apiClient.getCustomerOrder(orderId, { accessToken: token }),
          setSession,
        );
        setOrder(response.order);
      } catch (error) {
        if (!silent) {
          setErrorMessage(
            isApiError(error) ? error.message : t(localeRef.current, 'error.network'),
          );
        }
      } finally {
        isFetchingRef.current = false;
        setIsLoading(false);
      }
    },
    [orderId],
  );

  useEffect(() => {
    if (!sessionHydrated) {
      return;
    }
    if (!session) {
      setIsLoading(false);
      return;
    }
    void fetchOrder(session, false);
  }, [sessionHydrated, session, fetchOrder]);

  const handleOrderStatusChanged = useCallback(
    (event: RealtimeOrderStatusChangedEvent) => {
      if (event.orderId !== orderId) {
        return;
      }
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: event.status,
              totalPaise: event.totalPaise,
              upiIntentUri: null,
              ...(event.estimatedReadyMinutes !== undefined
                ? { estimatedReadyMinutes: event.estimatedReadyMinutes }
                : {}),
            }
          : prev,
      );
      if (session) {
        void fetchOrder(session, true);
      }
    },
    [orderId, session, fetchOrder],
  );

  const handleOrderItemsUpdated = useCallback(
    (event: RealtimeOrderItemsUpdatedEvent) => {
      if (event.orderId !== orderId) {
        return;
      }
      setLiveItemsEditedNotice(true);
      setOrder((prev) =>
        prev ? { ...prev, totalPaise: event.newTotalPaise, upiIntentUri: null } : prev,
      );
      if (session) {
        void fetchOrder(session, true);
      }
    },
    [orderId, session, fetchOrder],
  );

  const handleSocketAuthError = useCallback(() => {
    void refreshStoredSession().then((refreshed) => {
      setSession(refreshed);
    });
  }, []);

  const isTerminal = order ? isOrderTerminalStatus(order.status) : false;

  const { connectionState } = useRealtimeSocket({
    accessToken: session?.accessToken,
    orderId,
    enabled: Boolean(session) && !isTerminal,
    onOrderStatusChanged: handleOrderStatusChanged,
    onOrderItemsUpdated: handleOrderItemsUpdated,
    onAuthError: handleSocketAuthError,
  });

  // 15-second polling fallback whenever order is active (especially on weak 4G / WS disconnects).
  useEffect(() => {
    if (!session || isTerminal) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchOrder(session, true);
    }, POLL_FALLBACK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [session, isTerminal, fetchOrder]);

  const handleCancelOrder = async () => {
    if (!session || !order || !canCustomerCancelOrder(order.status) || isCancelling) {
      return;
    }
    setIsCancelling(true);
    setErrorMessage(null);
    try {
      await runWithAuthRetry(
        session,
        (token) =>
          apiClient.cancelCustomerOrder(
            order.id,
            { reason: tr('orderTrack.cancelReasonDefault') },
            { accessToken: token },
          ),
        setSession,
      );
      await fetchOrder(session, true);
    } catch (error) {
      if (isApiError(error) && error.status === 409) {
        setErrorMessage(tr('error.orderAlreadyHandled'));
        await fetchOrder(session, true);
      } else {
        setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
      }
    } finally {
      setIsCancelling(false);
    }
  };

  const stepper = useMemo(
    () => (order ? buildOrderStepper(order.fulfillmentType, order.status) : null),
    [order],
  );

  const hasEditedItems = useMemo(() => {
    if (liveItemsEditedNotice) {
      return true;
    }
    return Boolean(
      order?.items.some(
        (item) => item.status === 'UNAVAILABLE_REMOVED' || item.status === 'QUANTITY_ADJUSTED',
      ),
    );
  }, [order, liveItemsEditedNotice]);

  const computedUpiUri = useMemo(() => {
    if (!order) {
      return null;
    }
    if (
      order.status === 'CANCELLED' ||
      order.status === 'REJECTED' ||
      order.status === 'DECLINED_TIMEOUT' ||
      order.paymentStatus === 'RECEIVED'
    ) {
      return null;
    }
    // Always derive UPI URI from live order.totalPaise when upiId is known so live edits update the QR amount immediately.
    const computed = formatUpiIntentUri({
      upiId: order.store.upiId,
      payeeName: order.store.upiPayeeName ?? order.store.name,
      amountPaise: order.totalPaise,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      paymentStatus: order.paymentStatus,
    });
    if (computed) {
      return computed;
    }
    if (order.upiIntentUri && order.upiIntentUri.startsWith('upi://pay?')) {
      return order.upiIntentUri;
    }
    return null;
  }, [order]);

  if (sessionHydrated && !session) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <h1 className="text-xl font-bold text-store-text">{tr('orderTrack.title')}</h1>
        <p className="text-sm text-store-text-muted">{tr('orderTrack.signInPrompt')}</p>
        <PhoneOtpModal
          isOpen
          inline
          locale={locale}
          purpose="LOGIN"
          roleHint="CUSTOMER"
          showNameField={false}
          onAuthenticated={(newSession) => setSession(newSession)}
        />
      </main>
    );
  }

  const telHref = buildTelHref(order?.store.phone ?? profile.contact.phone);
  const whatsappHref = order
    ? order.store.whatsappOptIn && order.store.whatsappNumber
      ? buildWhatsAppHref(order.store.whatsappNumber)
      : null
    : profile.contact.whatsappOptIn && profile.contact.whatsappNumber
      ? buildWhatsAppHref(profile.contact.whatsappNumber)
      : null;

  const alternativePincode =
    (order?.fulfillmentType === 'DELIVERY'
      ? extractAddressSnapshot(order.addressSnapshotJson)?.pincode
      : null) ??
    order?.store.pincode ??
    profile.pincode;

  const declineReason =
    order?.events
      .slice()
      .reverse()
      .find((ev) => ev.toStatus === 'REJECTED' || ev.toStatus === 'DECLINED_TIMEOUT')?.reason ??
    null;

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/${profile.slug}`}
          className="inline-flex min-h-[48px] items-center text-sm font-semibold text-store-accent underline-offset-2 hover:underline"
        >
          ← {tr('checkout.backToStore', { storeName: profile.name })}
        </Link>

        <div className="flex items-center gap-2">
          {session ? (
            <button
              type="button"
              onClick={() => void fetchOrder(session, false)}
              className="inline-flex min-h-[48px] items-center rounded-xl border border-store-border bg-white px-3 text-xs font-semibold text-store-text hover:bg-store-surface"
            >
              {tr('orderTrack.refreshNow')}
            </button>
          ) : null}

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
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </div>
      ) : null}

      {isLoading && !order ? (
        <p className="rounded-2xl border border-store-border bg-white p-6 text-center text-sm text-store-text-muted">
          {tr('realtime.status.connecting')}
        </p>
      ) : order ? (
        <>
          <header className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-xl font-bold text-store-text">
                  {tr('orderTrack.orderNumber', { orderNumber: order.orderNumber })}
                </h1>
                <p className="mt-1 text-xs text-store-text-muted">
                  {tr('orderTrack.placedAt', { time: formatIstDateTime(order.placedAt) })}
                </p>
              </div>
              <span className="inline-flex min-h-[32px] items-center rounded-full bg-store-primary px-3 py-1 text-xs font-bold text-store-primary-fg">
                {tr(getStatusMessageKey(order.status))}
              </span>
            </div>

            {order.status === 'ACCEPTED' && order.estimatedReadyMinutes ? (
              <p className="mt-3 rounded-xl bg-store-surface px-3 py-2 text-sm font-semibold text-store-accent">
                {tr('orderTrack.readyEstimate', { minutes: order.estimatedReadyMinutes })}
              </p>
            ) : null}

            {!isTerminal && connectionState !== 'idle' ? (
              <p className="mt-2 text-xs text-store-text-muted">
                {connectionState === 'connected'
                  ? tr('realtime.status.connected')
                  : connectionState === 'reconnecting'
                    ? tr('realtime.status.reconnecting')
                    : connectionState === 'connecting'
                      ? tr('realtime.status.connecting')
                      : tr('realtime.status.disconnected')}
              </p>
            ) : null}
          </header>

          {/* Item-Edit Diff Banner */}
          {hasEditedItems ? (
            <section
              role="status"
              data-testid="order-items-edited-banner"
              className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 shadow-sm"
            >
              <h2 className="text-sm font-bold text-amber-950">
                {tr('orderTrack.itemsEditedTitle')}
              </h2>
              <p className="mt-1 text-xs font-medium text-amber-900">
                {tr('orderTrack.itemsEditedBody', {
                  total: formatInrFromPaise(order.totalPaise),
                })}
              </p>
            </section>
          ) : null}

          {/* Large 4-digit Pickup Code when READY */}
          {order.fulfillmentType === 'PICKUP' &&
          order.status === 'READY' &&
          order.pickupCode ? (
            <section
              data-testid="pickup-code-card"
              className="rounded-2xl border-2 border-store-primary bg-store-surface p-5 text-center shadow-sm"
            >
              <h2 className="text-sm font-bold text-store-text">
                {tr('orderTrack.pickupCodeTitle')}
              </h2>
              <p className="mt-2 font-mono text-4xl font-extrabold tracking-[0.25em] text-store-primary">
                {order.pickupCode}
              </p>
              <p className="mt-2 text-xs text-store-text-muted">
                {tr('orderTrack.pickupCodeHint')}
              </p>
            </section>
          ) : null}

          {/* Declined / Timeout Alternative Stores Card */}
          {order.status === 'REJECTED' || order.status === 'DECLINED_TIMEOUT' ? (
            <section className="rounded-2xl border border-rose-300 bg-rose-50 p-5 shadow-sm">
              <h2 className="text-base font-bold text-rose-950">
                {tr('orderTrack.declinedTitle')}
              </h2>
              {declineReason ? (
                <p className="mt-1 text-xs font-medium text-rose-900">
                  {tr('orderTrack.declinedReason', { reason: declineReason })}
                </p>
              ) : null}
              <Link
                href={`/stores?pincode=${encodeURIComponent(alternativePincode)}`}
                className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800"
              >
                {tr('orderTrack.browseOtherStores', { pincode: alternativePincode })}
              </Link>
            </section>
          ) : null}

          {/* Visual Status Stepper */}
          {stepper ? (
            <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-store-text">{tr('orderTrack.title')}</h2>
              <ol className="mt-4 space-y-3">
                {stepper.steps.map((step, index) => {
                  const label =
                    step.status === 'DELIVERED' && order.fulfillmentType === 'PICKUP'
                      ? tr('orderTrack.step.PICKED_UP')
                      : tr(getStatusMessageKey(step.status));
                  const badgeStyle =
                    step.state === 'completed'
                      ? 'bg-store-primary text-store-primary-fg'
                      : step.state === 'current'
                        ? 'border-2 border-store-primary bg-store-surface text-store-primary'
                        : 'border border-slate-300 bg-slate-100 text-slate-500';
                  return (
                    <li key={step.status} className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${badgeStyle}`}
                      >
                        {step.state === 'completed' ? '✓' : index + 1}
                      </span>
                      <span
                        className={
                          step.state === 'upcoming'
                            ? 'text-sm text-store-text-muted'
                            : 'text-sm font-bold text-store-text'
                        }
                      >
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {canCustomerCancelOrder(order.status) ? (
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => void handleCancelOrder()}
                  className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                >
                  {isCancelling ? tr('orderTrack.cancelling') : tr('orderTrack.cancelCta')}
                </button>
              ) : null}
            </section>
          ) : null}

          {/* Direct UPI Payment Block */}
          {computedUpiUri ? (
            <UpiPaymentCard
              upiIntentUri={computedUpiUri}
              payeeName={order.store.upiPayeeName ?? order.store.name}
              amountPaise={order.totalPaise}
              locale={locale}
            />
          ) : null}

          {/* Items & Totals */}
          <section className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-store-text">{tr('orderTrack.itemsTitle')}</h2>
            <ul className="mt-3 divide-y divide-store-border/60 text-sm">
              {order.items.map((item) => {
                const name =
                  locale === 'kn' && item.nameSnapshotKn
                    ? item.nameSnapshotKn
                    : item.nameSnapshotEn;
                const isRemoved = item.status === 'UNAVAILABLE_REMOVED';
                const isAdjusted = item.status === 'QUANTITY_ADJUSTED';
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className={isRemoved ? 'text-store-text-muted line-through' : 'font-medium text-store-text'}>
                        {name}
                        {item.weightGrams ? ` (${formatMeasureLabel(item.weightGrams, 'WEIGHT', locale)})` : ''} ×{' '}
                        {item.quantity}
                      </p>
                      {isRemoved ? (
                        <span className="mt-0.5 inline-block rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                          {tr('orderTrack.itemRemovedBadge')}
                        </span>
                      ) : isAdjusted ? (
                        <span className="mt-0.5 inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          {tr('orderTrack.itemAdjustedBadge')}
                        </span>
                      ) : null}
                    </div>
                    <span className={isRemoved ? 'shrink-0 text-store-text-muted line-through' : 'shrink-0 font-semibold text-store-text'}>
                      {formatInrFromPaise(item.lineTotalPaise)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 space-y-1.5 border-t border-store-border pt-3 text-sm">
              <div className="flex justify-between text-store-text-muted">
                <span>{tr('storefront.cart.subtotal')}</span>
                <span>{formatInrFromPaise(order.subtotalPaise)}</span>
              </div>
              <div className="flex justify-between text-store-text-muted">
                <span>{tr('storefront.cart.deliveryFee')}</span>
                <span>
                  {order.deliveryFeePaise === 0
                    ? tr('storefront.cart.deliveryFree')
                    : formatInrFromPaise(order.deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-store-border pt-2 text-base font-bold text-store-text">
                <span>{tr('storefront.cart.total')}</span>
                <span>{formatInrFromPaise(order.totalPaise)}</span>
              </div>
            </div>
          </section>

          {/* Store Contact */}
          <section className="flex flex-wrap gap-3">
            {telHref ? (
              <a
                href={telHref}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-bold text-store-text hover:bg-store-surface"
              >
                {tr('storefront.contact.call')}
              </a>
            ) : null}
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-bold text-store-text hover:bg-store-surface"
              >
                {tr('storefront.contact.whatsapp')}
              </a>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}
