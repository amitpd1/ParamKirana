import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DELIVERY_LINK_TTL_MS,
  createSignedDeliveryToken,
  hashDeliveryToken,
  verifySignedDeliveryToken,
} from './delivery-token.util';
import {
  computeOrderLineTotalPaise,
  getIstDateRangeUtc,
  isUuid,
  recalculateOrderTotals,
} from './order-math.util';

describe('B-03 order-math & delivery-token utilities', () => {
  it('computes accurate IST [startUtc, endUtc) calendar windows and rejects invalid dates', () => {
    const range = getIstDateRangeUtc('2026-12-10');
    expect(range).not.toBeNull();
    expect(range?.dateIst).toBe('2026-12-10');
    // 2026-12-10 00:00:00 IST == 2026-12-09 18:30:00 UTC
    expect(range?.startUtc.toISOString()).toBe('2026-12-09T18:30:00.000Z');
    expect(range?.endUtc.toISOString()).toBe('2026-12-10T18:30:00.000Z');

    // Invalid calendar dates return null
    expect(getIstDateRangeUtc('2026-02-31')).toBeNull();
    expect(getIstDateRangeUtc('not-a-date')).toBeNull();

    // Default uses current IST date (2026-12-09T20:00:00Z == 2026-12-10 01:30 IST)
    const lateUtc = new Date('2026-12-09T20:00:00.000Z');
    const istRange = getIstDateRangeUtc(undefined, lateUtc);
    expect(istRange?.dateIst).toBe('2026-12-10');
  });

  it('recalculates order totals with free-delivery threshold and pickup zero-fee rules', () => {
    expect(computeOrderLineTotalPaise(2_800, 3)).toBe(8_400);

    // Delivery: subtotal >= freeDeliveryAbovePaise => fee 0
    const freeDelivery = recalculateOrderTotals(
      [
        { status: 'ACTIVE', lineTotalPaise: 30_000 },
        { status: 'QUANTITY_ADJUSTED', lineTotalPaise: 25_000 },
      ],
      { deliveryFeePaise: 2_500, freeDeliveryAbovePaise: 50_000 },
      'DELIVERY',
    );
    expect(freeDelivery).toEqual({
      subtotalPaise: 55_000,
      deliveryFeePaise: 0,
      totalPaise: 55_000,
      activeItemCount: 2,
    });

    // Delivery: removing an item drops subtotal below threshold => delivery fee applies
    const withFee = recalculateOrderTotals(
      [
        { status: 'ACTIVE', lineTotalPaise: 30_000 },
        { status: 'UNAVAILABLE_REMOVED', lineTotalPaise: 0 },
      ],
      { deliveryFeePaise: 2_500, freeDeliveryAbovePaise: 50_000 },
      'DELIVERY',
    );
    expect(withFee).toEqual({
      subtotalPaise: 30_000,
      deliveryFeePaise: 2_500,
      totalPaise: 32_500,
      activeItemCount: 1,
    });

    // Pickup always has 0 delivery fee
    const pickup = recalculateOrderTotals(
      [{ status: 'ACTIVE', lineTotalPaise: 10_000 }],
      { deliveryFeePaise: 2_500, freeDeliveryAbovePaise: 50_000 },
      'PICKUP',
    );
    expect(pickup.deliveryFeePaise).toBe(0);
    expect(pickup.totalPaise).toBe(10_000);
  });

  it('creates and verifies HMAC-signed 24h delivery helper tokens and rejects tampering', () => {
    const orderId = randomUUID();
    const now = new Date('2026-12-10T10:00:00.000Z');
    const secret = 'test-delivery-secret-at-least-32-chars-01';

    const link = createSignedDeliveryToken(orderId, now, secret);
    expect(link.path).toBe(`/d/${link.token}`);
    expect(link.tokenHash).toBe(hashDeliveryToken(link.token));
    expect(link.expiresAt.getTime() - now.getTime()).toBe(DELIVERY_LINK_TTL_MS);

    // Valid verification
    expect(verifySignedDeliveryToken(link.token, orderId, link.expiresAt, secret)).toBe(true);

    // Tampered token, wrong orderId, wrong expiry, or wrong secret all fail
    expect(verifySignedDeliveryToken(`${link.token}x`, orderId, link.expiresAt, secret)).toBe(
      false,
    );
    expect(verifySignedDeliveryToken(link.token, randomUUID(), link.expiresAt, secret)).toBe(false);
    expect(
      verifySignedDeliveryToken(
        link.token,
        orderId,
        new Date(link.expiresAt.getTime() + 1000),
        secret,
      ),
    ).toBe(false);
    expect(
      verifySignedDeliveryToken(
        link.token,
        orderId,
        link.expiresAt,
        'other-delivery-secret-at-least-32-chars-02',
      ),
    ).toBe(false);
    expect(isUuid(orderId)).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
  });
});
