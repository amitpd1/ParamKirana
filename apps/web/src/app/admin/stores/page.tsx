'use client';

import type { StoreStatus, StoreVertical } from '@paramkirana/shared';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useAdminContext } from '@/components/admin/AdminAuthContext';
import { adminApiClient, type AdminStoreRow } from '@/lib/admin-api';
import { isApiError } from '@/lib/api-client';
import { type MessageKey, createTranslator } from '@/lib/i18n';
import { sanitizePublicImageUrl } from '@/lib/storefront-data';

const STATUS_OPTIONS: readonly StoreStatus[] = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'LIVE',
  'SUSPENDED',
];

function getStoreStatusKey(status: StoreStatus): MessageKey {
  switch (status) {
    case 'DRAFT':
      return 'admin.stores.status.DRAFT';
    case 'PENDING_VERIFICATION':
      return 'admin.stores.status.PENDING_VERIFICATION';
    case 'LIVE':
      return 'admin.stores.status.LIVE';
    case 'SUSPENDED':
      return 'admin.stores.status.SUSPENDED';
  }
}

function getStoreVerticalKey(vertical: StoreVertical): MessageKey {
  switch (vertical) {
    case 'GROCERY':
      return 'admin.stores.vertical.GROCERY';
    case 'PRODUCE':
      return 'admin.stores.vertical.PRODUCE';
    case 'BAKERY':
      return 'admin.stores.vertical.BAKERY';
    case 'STATIONERY':
      return 'admin.stores.vertical.STATIONERY';
    case 'HARDWARE':
      return 'admin.stores.vertical.HARDWARE';
    case 'APPAREL':
      return 'admin.stores.vertical.APPAREL';
    case 'ELECTRONICS':
      return 'admin.stores.vertical.ELECTRONICS';
    case 'GENERAL':
      return 'admin.stores.vertical.GENERAL';
  }
}

interface AppliedStoreFilters {
  status: StoreStatus | '';
  city: string;
  pincode: string;
  q: string;
}

export default function AdminStoresPage() {
  const { locale, runAdminRequest } = useAdminContext();
  const tr = createTranslator(locale);

  const [statusFilter, setStatusFilter] = useState<StoreStatus | ''>('');
  const [cityInput, setCityInput] = useState('');
  const [pincodeInput, setPincodeInput] = useState('');
  const [searchInput, setSearchInput] = useState('');

  const [appliedFilters, setAppliedFilters] = useState<AppliedStoreFilters>({
    status: '',
    city: '',
    pincode: '',
    q: '',
  });

  const [stores, setStores] = useState<AdminStoreRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [busyStoreId, setBusyStoreId] = useState<string | null>(null);
  const [suspendTargetId, setSuspendTargetId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);

  const loadStores = useCallback(
    async (filters: AppliedStoreFilters, cursor?: string) => {
      fetchControllerRef.current?.abort();
      const controller = new AbortController();
      fetchControllerRef.current = controller;

      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await runAdminRequest((token) =>
          adminApiClient.listStores(
            {
              status: filters.status || undefined,
              city: filters.city || undefined,
              pincode: filters.pincode || undefined,
              q: filters.q || undefined,
              cursor,
              limit: 50,
            },
            { accessToken: token, signal: controller.signal },
          ),
        );
        if (controller.signal.aborted) {
          return;
        }
        setStores((prev) => (cursor ? [...prev, ...res.stores] : res.stores));
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (error) {
        if (!controller.signal.aborted) {
          setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [runAdminRequest, tr],
  );

  useEffect(() => {
    void loadStores(appliedFilters);
    return () => {
      fetchControllerRef.current?.abort();
    };
  }, [appliedFilters, loadStores]);

  const handleFilterSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanedPincode = pincodeInput.trim();
    if (cleanedPincode.length > 0 && cleanedPincode.length !== 6) {
      setErrorMessage(tr('stores.invalidPincode'));
      return;
    }
    setErrorMessage(null);
    setAppliedFilters({
      status: statusFilter,
      city: cityInput.trim(),
      pincode: cleanedPincode,
      q: searchInput.trim(),
    });
  };

  const handleUpdateStatus = async (
    store: AdminStoreRow,
    targetStatus: StoreStatus,
    reason?: string,
  ) => {
    setBusyStoreId(store.id);
    setErrorMessage(null);
    setNotice(null);
    try {
      const res = await runAdminRequest((token) =>
        adminApiClient.updateStoreStatus(
          store.id,
          {
            status: targetStatus,
            ...(reason && reason.trim().length >= 2 ? { reason: reason.trim() } : {}),
          },
          { accessToken: token },
        ),
      );
      setStores((prev) =>
        prev.map((row) => (row.id === store.id ? { ...row, ...res.store, status: targetStatus } : row)),
      );
      setSuspendTargetId(null);
      setSuspendReason('');
      setNotice(
        tr('admin.stores.statusUpdated', {
          storeName: store.name,
          status: tr(getStoreStatusKey(targetStatus)),
        }),
      );
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setBusyStoreId(null);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900">{tr('admin.stores.title')}</h2>
        <button
          type="button"
          onClick={() => void loadStores(appliedFilters)}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
        >
          {tr('admin.common.refresh')}
        </button>
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-5"
      >
        <select
          aria-label={tr('admin.stores.filterStatus')}
          value={statusFilter}
          onChange={(event) => {
            const nextStatus = event.target.value as StoreStatus | '';
            setStatusFilter(nextStatus);
            setAppliedFilters((prev) => ({ ...prev, status: nextStatus }));
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{tr('admin.common.all')}</option>
          {STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {tr(getStoreStatusKey(status))}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={cityInput}
          onChange={(event) => setCityInput(event.target.value)}
          placeholder={tr('admin.stores.filterCity')}
          aria-label={tr('admin.stores.filterCity')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pincodeInput}
          onChange={(event) =>
            setPincodeInput(event.target.value.replace(/\D/g, '').slice(0, 6))
          }
          placeholder={tr('admin.stores.filterPincode')}
          aria-label={tr('admin.stores.filterPincode')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <input
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder={tr('admin.stores.filterSearch')}
          aria-label={tr('admin.stores.filterSearch')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <button
          type="submit"
          className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
        >
          {tr('admin.common.search')}
        </button>
      </form>

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          {notice}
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

      {isLoading && stores.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('app.loading')}
        </p>
      ) : stores.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('admin.common.noData')}
        </p>
      ) : (
        <ul className="space-y-3">
          {stores.map((store) => {
            const safeLogo = sanitizePublicImageUrl(store.logoUrl);
            return (
              <li
                key={store.id}
                data-testid={`admin-store-row-${store.slug}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {safeLogo ? (
                      <img
                        src={safeLogo}
                        alt={store.name}
                        width={48}
                        height={48}
                        className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : null}

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{store.name}</h3>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                          /{store.slug}
                        </span>
                        <span
                          className={
                            store.status === 'LIVE'
                              ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900'
                              : store.status === 'SUSPENDED'
                                ? 'rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-900'
                                : 'rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900'
                          }
                        >
                          {tr(getStoreStatusKey(store.status))}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-600">
                        {store.addressLine} — {store.city} {store.pincode} · {store.phoneMasked} ·{' '}
                        {tr(getStoreVerticalKey(store.vertical))}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <span
                          className={
                            store.fssaiNumber
                              ? 'rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-900'
                              : 'rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-900'
                          }
                        >
                          {store.fssaiNumber
                            ? tr('storefront.badge.fssai', { number: store.fssaiNumber })
                            : tr('admin.stores.fssaiMissing')}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {store.upiId
                            ? `${tr('admin.stores.upiConfigured', { upiId: store.upiId })}${
                                store.upiPayeeName ? ` (${store.upiPayeeName})` : ''
                              }`
                            : tr('admin.stores.upiMissing')}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {tr('admin.stores.counts', {
                            products: store.productCount,
                            orders: store.orderCount,
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {store.status !== 'LIVE' ? (
                      <button
                        type="button"
                        disabled={busyStoreId === store.id}
                        onClick={() => void handleUpdateStatus(store, 'LIVE')}
                        className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {tr('admin.stores.approveLive')}
                      </button>
                    ) : null}

                    {store.status !== 'SUSPENDED' ? (
                      <button
                        type="button"
                        disabled={busyStoreId === store.id}
                        onClick={() => {
                          setSuspendTargetId(store.id);
                          setSuspendReason('');
                        }}
                        className="inline-flex min-h-[44px] items-center rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-60"
                      >
                        {tr('admin.stores.suspend')}
                      </button>
                    ) : null}
                  </div>
                </div>

                {suspendTargetId === store.id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                    <input
                      type="text"
                      value={suspendReason}
                      onChange={(event) => setSuspendReason(event.target.value)}
                      placeholder={tr('admin.stores.suspendReasonPrompt')}
                      aria-label={tr('admin.stores.suspendReasonPrompt')}
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busyStoreId === store.id || suspendReason.trim().length < 2}
                      onClick={() => void handleUpdateStatus(store, 'SUSPENDED', suspendReason)}
                      className="min-h-[44px] rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                    >
                      {tr('admin.stores.confirmSuspend')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSuspendTargetId(null)}
                      className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                    >
                      {tr('admin.common.cancel')}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && nextCursor ? (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadStores(appliedFilters, nextCursor)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
          >
            {tr('admin.common.loadMore')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
