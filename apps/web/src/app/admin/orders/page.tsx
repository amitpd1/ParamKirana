'use client';

import { ORDER_STATUSES, type OrderStatus } from '@paramkirana/shared';
import { useCallback, useEffect, useState } from 'react';
import { useAdminContext } from '@/components/admin/AdminAuthContext';
import { adminApiClient, type AdminOrderMonitorRow } from '@/lib/admin-api';
import { isApiError } from '@/lib/api-client';
import { formatInrFromPaise, formatIstDateTime } from '@/lib/formatters';
import { type MessageKey, createTranslator } from '@/lib/i18n';

const MONITOR_POLL_INTERVAL_MS = 15_000;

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

export default function AdminOrdersPage() {
  const { locale, runAdminRequest } = useAdminContext();
  const tr = createTranslator(locale);

  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [onlyStuck, setOnlyStuck] = useState(false);

  const [orders, setOrders] = useState<AdminOrderMonitorRow[]>([]);
  const [stuckPlacedCount, setStuckPlacedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOrders = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoading(true);
        setErrorMessage(null);
      }
      try {
        const res = await runAdminRequest((token) =>
          adminApiClient.monitorOrders(
            {
              status: statusFilter || undefined,
              onlyStuck: onlyStuck ? true : undefined,
              limit: 100,
            },
            { accessToken: token },
          ),
        );
        setErrorMessage(null);
        setOrders(res.orders);
        setStuckPlacedCount(res.stuckPlacedCount);
      } catch (error) {
        if (!silent) {
          setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
        }
      } finally {
        setIsLoading(false);
      }
    },
    [runAdminRequest, statusFilter, onlyStuck, tr],
  );

  useEffect(() => {
    void loadOrders(false);
  }, [loadOrders]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadOrders(true);
    }, MONITOR_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [loadOrders]);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900">{tr('admin.orders.title')}</h2>
        <button
          type="button"
          onClick={() => void loadOrders(false)}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
        >
          {tr('admin.common.refresh')}
        </button>
      </div>

      {stuckPlacedCount > 0 ? (
        <div
          role="alert"
          data-testid="admin-stuck-orders-banner"
          className="rounded-2xl border-2 border-rose-500 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-950"
        >
          {tr('admin.orders.stuckBanner', { count: stuckPlacedCount })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <select
          aria-label={tr('admin.orders.colStatus')}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as OrderStatus | '')}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{tr('admin.common.all')}</option>
          {ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {tr(getOrderStatusKey(status))}
            </option>
          ))}
        </select>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={onlyStuck}
            onChange={(event) => setOnlyStuck(event.target.checked)}
            className="h-5 w-5 accent-rose-700"
          />
          <span>{tr('admin.orders.onlyStuckToggle')}</span>
        </label>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </p>
      ) : null}

      {isLoading && orders.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('app.loading')}
        </p>
      ) : orders.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('admin.common.noData')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-3">{tr('admin.orders.colOrder')}</th>
                <th className="px-4 py-3">{tr('admin.orders.colStore')}</th>
                <th className="px-4 py-3">{tr('admin.orders.colCustomer')}</th>
                <th className="px-4 py-3">{tr('admin.orders.colStatus')}</th>
                <th className="px-4 py-3">{tr('admin.orders.colTotal')}</th>
                <th className="px-4 py-3">{tr('admin.orders.colAge')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {orders.map((order) => {
                const ageMinutes = Math.floor(order.placedAgeSeconds / 60);
                const ageSeconds = order.placedAgeSeconds % 60;
                return (
                  <tr
                    key={order.id}
                    data-stuck={order.isStuckPlaced ? 'true' : 'false'}
                    className={order.isStuckPlaced ? 'bg-rose-50 text-rose-950' : 'text-slate-900'}
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold">{order.orderNumber}</p>
                      <p className="text-[11px] text-slate-600">
                        {formatIstDateTime(order.placedAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{order.store.name}</p>
                      <p className="text-[11px] text-slate-600">{order.store.city}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{order.customer.name ?? '—'}</p>
                      <p className="font-mono text-[11px] text-slate-600">
                        {order.customer.phoneMasked}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          order.isStuckPlaced
                            ? 'inline-block rounded-full bg-rose-700 px-2.5 py-0.5 font-bold text-white'
                            : 'inline-block rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800'
                        }
                      >
                        {tr(getOrderStatusKey(order.status))}
                      </span>
                      {order.isStuckPlaced ? (
                        <span className="ml-1.5 inline-block rounded bg-rose-200 px-2 py-0.5 font-bold text-rose-950">
                          {tr('admin.orders.stuckBadge')}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {formatInrFromPaise(order.totalPaise)}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {tr('admin.orders.ageMinutes', {
                        minutes: ageMinutes,
                        seconds: ageSeconds,
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
