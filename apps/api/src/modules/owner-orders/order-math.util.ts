import type { FulfillmentType } from '@paramkirana/shared';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface IstDateRange {
  dateIst: string;
  startUtc: Date;
  endUtc: Date;
}

export interface OrderItemTotalInput {
  status: 'ACTIVE' | 'UNAVAILABLE_REMOVED' | 'QUANTITY_ADJUSTED';
  lineTotalPaise: number;
}

export interface StoreDeliveryPricing {
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
}

export interface RecalculatedOrderTotals {
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  activeItemCount: number;
}

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Computes the UTC [startUtc, endUtc) window corresponding to a calendar date in Asia/Kolkata (IST).
 * Returns null if an explicit date string is not a valid real calendar date (e.g. 2026-02-31).
 */
export function getIstDateRangeUtc(
  dateStr?: string,
  now: Date = new Date(),
): IstDateRange | null {
  let year: number;
  let monthIndex: number;
  let day: number;

  if (dateStr) {
    const match = ISO_DATE_REGEX.exec(dateStr);
    if (!match) {
      return null;
    }
    year = Number(match[1]);
    monthIndex = Number(match[2]) - 1;
    day = Number(match[3]);

    const probe = new Date(Date.UTC(year, monthIndex, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== monthIndex ||
      probe.getUTCDate() !== day
    ) {
      return null;
    }
  } else {
    const istDate = new Date(now.getTime() + IST_OFFSET_MS);
    year = istDate.getUTCFullYear();
    monthIndex = istDate.getUTCMonth();
    day = istDate.getUTCDate();
  }

  const startIstAsUtcMs = Date.UTC(year, monthIndex, day, 0, 0, 0, 0);
  const startUtc = new Date(startIstAsUtcMs - IST_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + DAY_MS);

  const monthStr = String(monthIndex + 1).padStart(2, '0');
  const dayStr = String(day).padStart(2, '0');

  return {
    dateIst: `${year}-${monthStr}-${dayStr}`,
    startUtc,
    endUtc,
  };
}

export function computeOrderLineTotalPaise(unitPricePaise: number, quantity: number): number {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new Error('unitPricePaise must be a non-negative integer');
  }
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error('quantity must be a non-negative integer');
  }
  return unitPricePaise * quantity;
}

export function recalculateOrderTotals(
  items: readonly OrderItemTotalInput[],
  deliveryPricing: StoreDeliveryPricing,
  fulfillmentType: FulfillmentType,
): RecalculatedOrderTotals {
  let subtotalPaise = 0;
  let activeItemCount = 0;

  for (const item of items) {
    if (item.status === 'UNAVAILABLE_REMOVED') {
      continue;
    }
    subtotalPaise += item.lineTotalPaise;
    activeItemCount += 1;
  }

  let deliveryFeePaise = 0;
  if (fulfillmentType === 'DELIVERY' && activeItemCount > 0) {
    const qualifiesForFreeDelivery =
      deliveryPricing.freeDeliveryAbovePaise !== null &&
      subtotalPaise >= deliveryPricing.freeDeliveryAbovePaise;
    deliveryFeePaise = qualifiesForFreeDelivery ? 0 : Math.max(0, deliveryPricing.deliveryFeePaise);
  }

  return {
    subtotalPaise,
    deliveryFeePaise,
    totalPaise: subtotalPaise + deliveryFeePaise,
    activeItemCount,
  };
}
