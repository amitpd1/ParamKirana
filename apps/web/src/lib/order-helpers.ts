import { IndianPhoneSchema, type FulfillmentType, type OrderStatus } from '@paramkirana/shared';
import type { PaymentStatus } from './api-types';

export interface UpiIntentParams {
  upiId: string | null | undefined;
  payeeName: string;
  amountPaise: number;
  orderNumber: string;
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
}

const NON_PAYABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CANCELLED',
  'REJECTED',
  'DECLINED_TIMEOUT',
]);

/**
 * Formats a direct-to-store UPI intent URI (`upi://pay?...`).
 * ParamKirana never collects or holds customer funds in MVP.
 */
export function formatUpiIntentUri(params: UpiIntentParams): string | null {
  const cleanUpiId = params.upiId?.trim();
  if (!cleanUpiId || !Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
    return null;
  }
  if (params.paymentStatus === 'RECEIVED') {
    return null;
  }
  if (params.orderStatus && NON_PAYABLE_STATUSES.has(params.orderStatus)) {
    return null;
  }

  const amountRupees = (params.amountPaise / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: cleanUpiId,
    pn: params.payeeName.trim() || 'ParamKirana Store',
    am: amountRupees,
    tn: `Order ${params.orderNumber}`,
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

export function canCustomerCancelOrder(status: OrderStatus): boolean {
  return status === 'PLACED';
}

export function isOrderTerminalStatus(status: OrderStatus): boolean {
  return (
    status === 'DELIVERED' ||
    status === 'REJECTED' ||
    status === 'DECLINED_TIMEOUT' ||
    status === 'CANCELLED'
  );
}

export type OrderStepState = 'completed' | 'current' | 'upcoming';

export interface OrderStepperItem {
  status: OrderStatus;
  state: OrderStepState;
}

export interface OrderStepperModel {
  steps: OrderStepperItem[];
  exceptionStatus: 'REJECTED' | 'DECLINED_TIMEOUT' | 'CANCELLED' | null;
}

const DELIVERY_FLOW: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const PICKUP_FLOW: readonly OrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'DELIVERED'];

export function buildOrderStepper(
  fulfillmentType: FulfillmentType,
  currentStatus: OrderStatus,
): OrderStepperModel {
  const flow = fulfillmentType === 'PICKUP' ? PICKUP_FLOW : DELIVERY_FLOW;

  if (
    currentStatus === 'REJECTED' ||
    currentStatus === 'DECLINED_TIMEOUT' ||
    currentStatus === 'CANCELLED'
  ) {
    return {
      steps: flow.map((status, index) => ({
        status,
        state: index === 0 ? 'completed' : 'upcoming',
      })),
      exceptionStatus: currentStatus,
    };
  }

  const currentIndex = flow.indexOf(currentStatus);
  const effectiveIndex = currentIndex === -1 ? 0 : currentIndex;

  return {
    steps: flow.map((status, index) => {
      if (index < effectiveIndex || (currentStatus === 'DELIVERED' && index === effectiveIndex)) {
        return { status, state: 'completed' };
      }
      if (index === effectiveIndex) {
        return { status, state: 'current' };
      }
      return { status, state: 'upcoming' };
    }),
    exceptionStatus: null,
  };
}

export interface ParsedAddressSnapshot {
  label: string | null;
  addressLine: string;
  landmark: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
}

export function extractAddressSnapshot(raw: unknown): ParsedAddressSnapshot | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  const addressLine =
    typeof candidate['addressLine'] === 'string' ? candidate['addressLine'].trim() : '';
  if (!addressLine) {
    return null;
  }

  const lat =
    typeof candidate['lat'] === 'number' &&
    Number.isFinite(candidate['lat']) &&
    candidate['lat'] >= -90 &&
    candidate['lat'] <= 90
      ? candidate['lat']
      : null;
  const lng =
    typeof candidate['lng'] === 'number' &&
    Number.isFinite(candidate['lng']) &&
    candidate['lng'] >= -180 &&
    candidate['lng'] <= 180
      ? candidate['lng']
      : null;

  return {
    label: typeof candidate['label'] === 'string' && candidate['label'].trim() ? candidate['label'].trim() : null,
    addressLine,
    landmark:
      typeof candidate['landmark'] === 'string' && candidate['landmark'].trim()
        ? candidate['landmark'].trim()
        : null,
    pincode:
      typeof candidate['pincode'] === 'string' && candidate['pincode'].trim()
        ? candidate['pincode'].trim()
        : null,
    lat,
    lng,
  };
}

export function buildExternalMapsUrl(lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  const latStr = lat.toFixed(6);
  const lngStr = lng.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lngStr}#map=17/${latStr}/${lngStr}`;
}

export function normalizeIndianPhoneInput(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  let candidate: string;
  if (digits.length === 10) {
    candidate = `+91${digits}`;
  } else if (digits.length === 12 && digits.startsWith('91')) {
    candidate = `+${digits}`;
  } else {
    return null;
  }
  const parsed = IndianPhoneSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
