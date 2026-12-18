import { randomInt } from 'node:crypto';

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Formats a direct-to-store UPI intent URI (`upi://pay?...`).
 * The platform never collects or holds customer funds in MVP.
 */
export function buildUpiIntentUri(params: {
  upiId: string | null | undefined;
  payeeName: string;
  amountPaise: number;
  orderNumber: string;
}): string | null {
  const cleanUpiId = params.upiId?.trim();
  if (!cleanUpiId || !Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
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

export function generateOrderNumber(nowUtc: Date = new Date()): string {
  const istYyyyMmDd = IST_DATE_FORMATTER.format(nowUtc).replace(/-/g, '');
  const randomSuffix = String(randomInt(100000, 1000000));
  return `PK-${istYyyyMmDd}-${randomSuffix}`;
}

export function generatePickupCode(): string {
  return String(randomInt(1000, 10000));
}
