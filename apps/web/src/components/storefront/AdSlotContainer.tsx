'use client';

import type { RecordAdEventInput } from '@paramkirana/shared';
import { useEffect, useRef } from 'react';
import { apiClient } from '@/lib/api-client';
import type { StoreAdSlotView } from '@/lib/api-types';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';

export interface AdSlotContainerProps {
  storeSlug: string;
  slotKey: string;
  featureFlags: Record<string, unknown>;
  adSlots: readonly StoreAdSlotView[];
  locale: SupportedLocale;
}

export function buildAdEventPayload(
  slotKey: string,
  eventType: 'IMPRESSION' | 'CLICK',
): RecordAdEventInput {
  return {
    slotKey,
    eventType,
  };
}

/**
 * Renders NOTHING (zero height) while `ads_enabled !== true` or when no slot matches `slotKey`.
 * When enabled, reserves a fixed height (96px) to avoid layout shift and records contextual
 * impression/click events strictly matching `RecordAdEventSchema` (zero PII).
 */
export function AdSlotContainer({
  storeSlug,
  slotKey,
  featureFlags,
  adSlots,
  locale,
}: AdSlotContainerProps) {
  const adsEnabled = featureFlags['ads_enabled'] === true;
  const matchedSlot = adsEnabled ? adSlots.find((slot) => slot.slotKey === slotKey) : undefined;
  const impressionSentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!matchedSlot) {
      return;
    }
    const dedupeKey = `${storeSlug}:${matchedSlot.slotKey}`;
    if (impressionSentRef.current === dedupeKey) {
      return;
    }
    impressionSentRef.current = dedupeKey;

    const payload = buildAdEventPayload(matchedSlot.slotKey, 'IMPRESSION');
    void apiClient.recordAdEvent(storeSlug, payload).catch(() => undefined);
  }, [storeSlug, matchedSlot]);

  if (!matchedSlot) {
    return null;
  }

  const tr = createTranslator(locale);

  const handleClick = () => {
    const payload = buildAdEventPayload(matchedSlot.slotKey, 'CLICK');
    void apiClient.recordAdEvent(storeSlug, payload).catch(() => undefined);
  };

  return (
    <aside
      data-testid={`ad-slot-${matchedSlot.slotKey}`}
      aria-label={tr('storefront.ad.badge')}
      className="h-24 w-full overflow-hidden rounded-2xl border border-store-border bg-white px-4 py-3 shadow-sm"
    >
      <div className="flex h-full items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-block rounded-full bg-store-surface px-2.5 py-0.5 text-[11px] font-semibold text-store-accent">
            {tr('storefront.ad.badge')}
          </span>
          <p className="mt-1 truncate text-sm font-semibold text-store-text">
            {tr('storefront.ad.houseTitle')}
          </p>
          <p className="truncate text-xs text-store-text-muted">{tr('storefront.ad.houseBody')}</p>
        </div>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl border border-store-border bg-store-surface px-3 text-xs font-semibold text-store-text hover:bg-store-primary hover:text-store-primary-fg"
        >
          {tr('storefront.ad.badge')}
        </button>
      </div>
    </aside>
  );
}
