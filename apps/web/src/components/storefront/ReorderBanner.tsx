'use client';

import { useEffect, useRef, useState } from 'react';
import { apiClient, isApiError } from '@/lib/api-client';
import type { CustomerOrderSummary, ReorderResponse } from '@/lib/api-types';
import { formatInrFromPaise } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { readStoredSession, refreshStoredSession } from '@/lib/session-storage';

export interface ReorderBannerProps {
  storeSlug: string;
  locale: SupportedLocale;
  onApplyReorder: (reorder: ReorderResponse) => void;
}

export function ReorderBanner({ storeSlug, locale, onApplyReorder }: ReorderBannerProps) {
  const tr = createTranslator(locale);
  const [lastOrder, setLastOrder] = useState<CustomerOrderSummary | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const activeSlugRef = useRef(storeSlug);

  useEffect(() => {
    activeSlugRef.current = storeSlug;
    setLastOrder(null);
    setFeedback(null);
    setIsReordering(false);

    let cancelled = false;
    const session = readStoredSession();
    if (!session) {
      return;
    }

    const loadLastOrder = async () => {
      try {
        const res = await apiClient.listCustomerOrders(
          { storeSlug, limit: 1 },
          { accessToken: session.accessToken },
        );
        if (!cancelled) {
          setLastOrder(res.orders[0] ?? null);
        }
      } catch (error) {
        if (isApiError(error) && error.status === 401) {
          const refreshed = await refreshStoredSession();
          if (!refreshed || cancelled) {
            return;
          }
          try {
            const retryRes = await apiClient.listCustomerOrders(
              { storeSlug, limit: 1 },
              { accessToken: refreshed.accessToken },
            );
            if (!cancelled) {
              setLastOrder(retryRes.orders[0] ?? null);
            }
          } catch {
            // Silently skip banner if customer orders cannot be loaded.
          }
        }
      }
    };

    void loadLastOrder();
    return () => {
      cancelled = true;
    };
  }, [storeSlug]);

  if (!lastOrder) {
    return null;
  }

  const handleReorder = async () => {
    const requestSlug = storeSlug;
    const session = readStoredSession();
    if (!session) {
      return;
    }
    setIsReordering(true);
    setFeedback(null);

    try {
      let response: ReorderResponse;
      try {
        response = await apiClient.reorderCustomerOrder(lastOrder.id, {
          accessToken: session.accessToken,
        });
      } catch (error) {
        if (isApiError(error) && error.status === 401) {
          const refreshed = await refreshStoredSession();
          if (!refreshed) {
            throw error;
          }
          response = await apiClient.reorderCustomerOrder(lastOrder.id, {
            accessToken: refreshed.accessToken,
          });
        } else {
          throw error;
        }
      }

      if (activeSlugRef.current !== requestSlug) {
        return;
      }

      if (response.availableItems.length === 0) {
        setFeedback(tr('storefront.reorder.noneAvailable'));
        return;
      }

      onApplyReorder(response);

      const parts = [
        tr('storefront.reorder.addedSummary', { count: response.availableItems.length }),
      ];
      if (response.unavailableItems.length > 0) {
        parts.push(
          tr('storefront.reorder.unavailableNotice', { count: response.unavailableItems.length }),
        );
      }
      if (response.priceChangedItems.length > 0) {
        parts.push(
          tr('storefront.reorder.priceChangedNotice', { count: response.priceChangedItems.length }),
        );
      }
      setFeedback(parts.join(' '));
    } catch {
      if (activeSlugRef.current === requestSlug) {
        setFeedback(tr('error.generic'));
      }
    } finally {
      if (activeSlugRef.current === requestSlug) {
        setIsReordering(false);
      }
    }
  };

  return (
    <section
      aria-label={tr('storefront.reorder.title')}
      className="rounded-2xl border border-store-border bg-white p-4 shadow-sm"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-store-text">{tr('storefront.reorder.title')}</h2>
          <p className="mt-0.5 text-xs text-store-text-muted">
            {tr('storefront.reorder.subtitle', {
              orderNumber: lastOrder.orderNumber,
              count: lastOrder.itemCount,
              total: formatInrFromPaise(lastOrder.totalPaise),
            })}
          </p>
        </div>

        <button
          type="button"
          disabled={isReordering}
          onClick={() => void handleReorder()}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-store-primary px-4 text-sm font-semibold text-store-primary-fg hover:bg-store-accent disabled:opacity-60"
        >
          {isReordering ? tr('storefront.reorder.loading') : tr('storefront.reorder.cta')}
        </button>
      </div>

      {feedback ? (
        <p role="status" className="mt-2.5 rounded-lg bg-store-surface px-3 py-2 text-xs text-store-text">
          {feedback}
        </p>
      ) : null}
    </section>
  );
}
