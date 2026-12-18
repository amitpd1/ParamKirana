'use client';

import { IndianPincodeSchema } from '@paramkirana/shared';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, isApiError } from '@/lib/api-client';
import type { PincodeStoreCard } from '@/lib/api-types';
import { formatInrFromPaise } from '@/lib/formatters';
import { type SupportedLocale, createTranslator, t } from '@/lib/i18n';

export interface PincodeStoresClientProps {
  initialPincode?: string;
}

export function PincodeStoresClient({ initialPincode = '' }: PincodeStoresClientProps) {
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const localeRef = useRef<SupportedLocale>(locale);
  localeRef.current = locale;
  const tr = createTranslator(locale);

  const [pincodeInput, setPincodeInput] = useState(initialPincode);
  const [searchedPincode, setSearchedPincode] = useState<string | null>(null);
  const [stores, setStores] = useState<PincodeStoreCard[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const lastAutoSearchedRef = useRef<string | null>(null);

  const runSearch = useCallback(async (rawPincode: string) => {
    const cleaned = rawPincode.trim();
    if (!IndianPincodeSchema.safeParse(cleaned).success) {
      setErrorMessage(t(localeRef.current, 'stores.invalidPincode'));
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await apiClient.findStoresByPincode(cleaned);
      setSearchedPincode(res.pincode);
      setStores(res.stores);
    } catch (error) {
      setErrorMessage(
        isApiError(error) ? error.message : t(localeRef.current, 'error.network'),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const trimmed = initialPincode.trim();
    if (
      trimmed &&
      lastAutoSearchedRef.current !== trimmed &&
      IndianPincodeSchema.safeParse(trimmed).success
    ) {
      lastAutoSearchedRef.current = trimmed;
      void runSearch(trimmed);
    }
  }, [initialPincode, runSearch]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSearch(pincodeInput);
  };

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-[48px] items-center text-sm font-semibold text-emerald-800 underline-offset-2 hover:underline"
        >
          ← {tr('app.title')}
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/account"
            className="inline-flex min-h-[48px] items-center text-xs font-semibold text-emerald-800 underline-offset-2 hover:underline"
          >
            {tr('storefront.nav.myAccount')}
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
      </div>

      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">{tr('stores.title')}</h1>
        <p className="mt-1 text-sm text-slate-600">{tr('stores.subtitle')}</p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <div className="flex-1">
            <label htmlFor="stores-pincode-input" className="sr-only">
              {tr('stores.pincodeLabel')}
            </label>
            <input
              id="stores-pincode-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pincodeInput}
              onChange={(event) =>
                setPincodeInput(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder={tr('stores.pincodePlaceholder')}
              className="min-h-[48px] w-full rounded-xl border border-slate-300 px-4 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {isLoading ? tr('stores.searching') : tr('stores.searchCta')}
          </button>
        </form>

        {errorMessage ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
          >
            {errorMessage}
          </p>
        ) : null}
      </header>

      {searchedPincode ? (
        <section className="space-y-3">
          {stores.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                {tr('stores.emptyTitle', { pincode: searchedPincode })}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">{tr('stores.emptyBody')}</p>
            </div>
          ) : (
            <>
              <p className="text-xs font-semibold text-slate-600">
                {tr('stores.resultCount', { count: stores.length, pincode: searchedPincode })}
              </p>
              <ul className="space-y-3">
                {stores.map((store) => (
                  <li
                    key={store.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">{store.name}</h2>
                        {store.tagline ? (
                          <p className="text-xs text-slate-600">{store.tagline}</p>
                        ) : null}
                        <p className="mt-1 text-xs text-slate-600">
                          {store.addressLine}
                          {store.landmark ? `, ${store.landmark}` : ''} — {store.city}{' '}
                          {store.pincode}
                        </p>
                      </div>
                      <span
                        className={
                          store.isOpenNow
                            ? 'inline-flex min-h-[28px] items-center rounded-full bg-emerald-700 px-3 py-0.5 text-xs font-semibold text-white'
                            : 'inline-flex min-h-[28px] items-center rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-800'
                        }
                      >
                        {store.isOpenNow
                          ? tr('storefront.status.open')
                          : tr('storefront.status.closed')}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-700">
                      {store.supportsPickup ? (
                        <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-medium text-emerald-900">
                          {tr('storefront.fulfillment.pickupFree')}
                        </span>
                      ) : null}
                      {store.supportsDelivery ? (
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-800">
                          {store.deliveryFeePaise === 0
                            ? tr('storefront.fulfillment.freeDelivery')
                            : tr('storefront.fulfillment.deliveryFee', {
                                fee: formatInrFromPaise(store.deliveryFeePaise),
                              })}
                        </span>
                      ) : null}
                      {store.minOrderPaise > 0 ? (
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-800">
                          {tr('storefront.fulfillment.minOrder', {
                            amount: formatInrFromPaise(store.minOrderPaise),
                          })}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-4">
                      <Link
                        href={`/${store.slug}`}
                        className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 sm:w-auto"
                      >
                        {tr('stores.openStoreCta')}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}
