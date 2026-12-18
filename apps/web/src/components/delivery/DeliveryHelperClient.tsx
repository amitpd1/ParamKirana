'use client';

import { useEffect, useState } from 'react';
import { apiClient, isApiError } from '@/lib/api-client';
import type { DeliveryHelperOrderView } from '@/lib/api-types';
import { formatInrFromPaise, formatMeasureLabel } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { buildExternalMapsUrl, extractAddressSnapshot } from '@/lib/order-helpers';

export interface DeliveryHelperClientProps {
  token: string;
}

export function DeliveryHelperClient({ token }: DeliveryHelperClientProps) {
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const tr = createTranslator(locale);

  const [order, setOrder] = useState<DeliveryHelperOrderView | null>(null);
  const [state, setState] = useState<'LOADING' | 'READY' | 'COMPLETED' | 'EXPIRED' | 'INVALID' | 'ERROR'>('LOADING');
  const [paymentReceived, setPaymentReceived] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('LOADING');

    apiClient
      .getDeliveryLink(token)
      .then((data) => {
        if (cancelled) {
          return;
        }
        setOrder(data);
        setPaymentReceived(data.amountToCollectPaise > 0);
        setState('READY');
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (isApiError(error)) {
          if (error.status === 410) {
            setState('EXPIRED');
            return;
          }
          if (error.status === 404) {
            setState('INVALID');
            return;
          }
        }
        setState('ERROR');
      });

    return () => {
      cancelled = true;
    };
  }, [token, retryCounter]);

  const handleMarkDelivered = async () => {
    if (!order || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await apiClient.completeDeliveryLink(token, {
        paymentReceived: order.amountToCollectPaise > 0 ? paymentReceived : false,
        ...(order.amountToCollectPaise > 0 && paymentReceived
          ? { paymentMethod: order.paymentMethod }
          : {}),
      });
      setState('COMPLETED');
    } catch (error) {
      if (isApiError(error) && error.status === 410) {
        setState('EXPIRED');
      } else {
        setSubmitError(isApiError(error) ? error.message : tr('error.network'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const parsedAddress = order ? extractAddressSnapshot(order.addressSnapshot) : null;
  const mapUrl =
    parsedAddress && parsedAddress.lat !== null && parsedAddress.lng !== null
      ? buildExternalMapsUrl(parsedAddress.lat, parsedAddress.lng)
      : null;

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-5 pb-12">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-emerald-900">{tr('deliveryHelper.title')}</span>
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

      {state === 'LOADING' ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('app.loading')}
        </p>
      ) : state === 'EXPIRED' ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
          <h1 className="text-xl font-bold text-amber-950">{tr('deliveryHelper.expiredTitle')}</h1>
          <p className="mt-2 text-sm text-amber-900">{tr('deliveryHelper.expiredBody')}</p>
        </section>
      ) : state === 'INVALID' ? (
        <section className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center">
          <h1 className="text-xl font-bold text-rose-950">{tr('deliveryHelper.invalidTitle')}</h1>
          <p className="mt-2 text-sm text-rose-900">{tr('deliveryHelper.invalidBody')}</p>
        </section>
      ) : state === 'ERROR' ? (
        <section className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center">
          <h1 className="text-lg font-bold text-rose-950">{tr('error.network')}</h1>
          <button
            type="button"
            onClick={() => setRetryCounter((count) => count + 1)}
            className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800"
          >
            {tr('error.retry')}
          </button>
        </section>
      ) : state === 'COMPLETED' && order ? (
        <section className="rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-6 text-center">
          <h1 className="text-xl font-bold text-emerald-950">
            {tr('deliveryHelper.completedTitle')}
          </h1>
          <p className="mt-2 text-sm text-emerald-900">
            {tr('deliveryHelper.completedBody', { orderNumber: order.orderNumber })}
          </p>
        </section>
      ) : order ? (
        <>
          <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">
              {tr('deliveryHelper.orderHeading', { orderNumber: order.orderNumber })}
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-700">
              {tr('deliveryHelper.storeLabel', { storeName: order.storeName })}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr('deliveryHelper.storePhone', { phone: order.storePhoneMasked })}
            </p>
          </header>

          {/* Customer & Address */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {tr('deliveryHelper.customerTitle')}
            </h2>
            <p className="mt-1 text-base font-bold text-slate-900">
              {order.customerName ?? tr('deliveryHelper.customerFallback')}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              {tr('deliveryHelper.contactPhone', { phone: order.customerPhoneMasked })}
            </p>

            {parsedAddress ? (
              <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-900">
                <p className="font-medium">{parsedAddress.addressLine}</p>
                {parsedAddress.landmark ? (
                  <p className="mt-1 text-xs font-semibold text-emerald-900">
                    {tr('deliveryHelper.landmarkPrefix', { landmark: parsedAddress.landmark })}
                  </p>
                ) : null}
                {parsedAddress.pincode ? (
                  <p className="mt-0.5 text-xs text-slate-600">{parsedAddress.pincode}</p>
                ) : null}
              </div>
            ) : null}

            {order.customerNote ? (
              <p className="mt-2.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">
                {order.customerNote}
              </p>
            ) : null}

            {mapUrl ? (
              <a
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-emerald-700 bg-emerald-50 px-4 text-sm font-bold text-emerald-900 hover:bg-emerald-100"
              >
                {tr('deliveryHelper.openMap')}
              </a>
            ) : null}
          </section>

          {/* Collection Amount */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {tr('deliveryHelper.collectTitle')}
            </h2>
            {order.amountToCollectPaise === 0 ? (
              <p className="mt-1 text-lg font-bold text-emerald-800">
                {tr('deliveryHelper.alreadyPaid')}
              </p>
            ) : (
              <>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">
                  {formatInrFromPaise(order.amountToCollectPaise)}
                </p>
                <p className="text-xs text-slate-600">
                  {order.paymentMethod === 'UPI_DIRECT'
                    ? tr('checkout.paymentUpi')
                    : tr('checkout.paymentCash')}
                </p>
                <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-medium text-slate-900">
                  <input
                    type="checkbox"
                    checked={paymentReceived}
                    onChange={(event) => setPaymentReceived(event.target.checked)}
                    className="h-5 w-5 accent-emerald-700"
                  />
                  <span>{tr('deliveryHelper.paymentCollectedToggle')}</span>
                </label>
              </>
            )}
          </section>

          {/* Items */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              {tr('deliveryHelper.itemsTitle', { count: order.items.length })}
            </h2>
            <ul className="mt-2 divide-y divide-slate-200 text-sm">
              {order.items.map((item) => {
                const name = locale === 'kn' && item.nameKn ? item.nameKn : item.nameEn;
                return (
                  <li key={item.id} className="flex justify-between gap-2 py-2">
                    <span className="text-slate-900">
                      {name}
                      {item.weightGrams
                        ? ` (${formatMeasureLabel(item.weightGrams, 'WEIGHT', locale)})`
                        : ''}{' '}
                      × {item.quantity}
                    </span>
                    <span className="shrink-0 font-semibold text-slate-900">
                      {formatInrFromPaise(item.lineTotalPaise)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {submitError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
            >
              {submitError}
            </p>
          ) : null}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleMarkDelivered()}
            className="flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-emerald-700 px-6 text-base font-extrabold text-white shadow-md hover:bg-emerald-800 disabled:opacity-60"
          >
            {isSubmitting
              ? tr('deliveryHelper.markingDelivered')
              : tr('deliveryHelper.markDeliveredCta')}
          </button>
        </>
      ) : null}
    </main>
  );
}
