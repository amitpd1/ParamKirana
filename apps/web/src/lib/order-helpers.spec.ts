import { describe, expect, it } from 'vitest';
import {
  buildExternalMapsUrl,
  buildOrderStepper,
  canCustomerCancelOrder,
  extractAddressSnapshot,
  formatUpiIntentUri,
  isOrderTerminalStatus,
  normalizeIndianPhoneInput,
} from './order-helpers';

describe('UPI intent URI formatting', () => {
  it('formats standard direct-to-store upi://pay intent URI with INR amount and order note', () => {
    const uri = formatUpiIntentUri({
      upiId: 'ravistores@upi',
      payeeName: 'Ravi Kirana Stores',
      amountPaise: 45_250,
      orderNumber: 'PK-20261218-123456',
      orderStatus: 'ACCEPTED',
      paymentStatus: 'PENDING',
    });

    expect(uri).not.toBeNull();
    expect(uri).toMatch(/^upi:\/\/pay\?/);
    const parsed = new URL(uri as string);
    expect(parsed.searchParams.get('pa')).toBe('ravistores@upi');
    expect(parsed.searchParams.get('pn')).toBe('Ravi Kirana Stores');
    expect(parsed.searchParams.get('am')).toBe('452.50');
    expect(parsed.searchParams.get('tn')).toBe('Order PK-20261218-123456');
    expect(parsed.searchParams.get('cu')).toBe('INR');
  });

  it('returns null when upiId is missing, amount is invalid, order is cancelled, or payment is received', () => {
    expect(
      formatUpiIntentUri({
        upiId: null,
        payeeName: 'Ravi Stores',
        amountPaise: 10_000,
        orderNumber: 'PK-1',
      }),
    ).toBeNull();

    expect(
      formatUpiIntentUri({
        upiId: 'ravi@upi',
        payeeName: 'Ravi Stores',
        amountPaise: 0,
        orderNumber: 'PK-1',
      }),
    ).toBeNull();

    expect(
      formatUpiIntentUri({
        upiId: 'ravi@upi',
        payeeName: 'Ravi Stores',
        amountPaise: 10_000,
        orderNumber: 'PK-1',
        orderStatus: 'CANCELLED',
      }),
    ).toBeNull();

    expect(
      formatUpiIntentUri({
        upiId: 'ravi@upi',
        payeeName: 'Ravi Stores',
        amountPaise: 10_000,
        orderNumber: 'PK-1',
        paymentStatus: 'RECEIVED',
      }),
    ).toBeNull();
  });
});

describe('order status stepper & cancel eligibility', () => {
  it('builds 5-step delivery stepper and marks completed/current/upcoming accurately', () => {
    const readyModel = buildOrderStepper('DELIVERY', 'READY');
    expect(readyModel.exceptionStatus).toBeNull();
    expect(readyModel.steps).toEqual([
      { status: 'PLACED', state: 'completed' },
      { status: 'ACCEPTED', state: 'completed' },
      { status: 'READY', state: 'current' },
      { status: 'OUT_FOR_DELIVERY', state: 'upcoming' },
      { status: 'DELIVERED', state: 'upcoming' },
    ]);

    const deliveredModel = buildOrderStepper('DELIVERY', 'DELIVERED');
    expect(deliveredModel.steps.every((step) => step.state === 'completed')).toBe(true);
  });

  it('builds 4-step pickup stepper (no OUT_FOR_DELIVERY step)', () => {
    const pickupModel = buildOrderStepper('PICKUP', 'ACCEPTED');
    expect(pickupModel.steps).toEqual([
      { status: 'PLACED', state: 'completed' },
      { status: 'ACCEPTED', state: 'current' },
      { status: 'READY', state: 'upcoming' },
      { status: 'DELIVERED', state: 'upcoming' },
    ]);
  });

  it('handles terminal exception statuses (REJECTED, DECLINED_TIMEOUT, CANCELLED)', () => {
    const declined = buildOrderStepper('DELIVERY', 'DECLINED_TIMEOUT');
    expect(declined.exceptionStatus).toBe('DECLINED_TIMEOUT');
    expect(declined.steps[0]?.state).toBe('completed');
    expect(declined.steps[1]?.state).toBe('upcoming');

    expect(isOrderTerminalStatus('DELIVERED')).toBe(true);
    expect(isOrderTerminalStatus('DECLINED_TIMEOUT')).toBe(true);
    expect(isOrderTerminalStatus('READY')).toBe(false);
  });

  it('allows customer cancellation strictly in PLACED state', () => {
    expect(canCustomerCancelOrder('PLACED')).toBe(true);
    expect(canCustomerCancelOrder('ACCEPTED')).toBe(false);
    expect(canCustomerCancelOrder('READY')).toBe(false);
    expect(canCustomerCancelOrder('OUT_FOR_DELIVERY')).toBe(false);
    expect(canCustomerCancelOrder('DELIVERED')).toBe(false);
    expect(canCustomerCancelOrder('CANCELLED')).toBe(false);
  });
});

describe('phone normalization & address snapshot extraction', () => {
  it('normalizes 10-digit and +91 Indian mobile numbers and rejects invalid ones', () => {
    expect(normalizeIndianPhoneInput('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhoneInput('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhoneInput('1234567890')).toBeNull();
    expect(normalizeIndianPhoneInput('98765')).toBeNull();
  });

  it('parses delivery address snapshot and builds OpenStreetMap link safely', () => {
    const parsed = extractAddressSnapshot({
      label: 'Home',
      addressLine: '42, 4th Cross, Jayanagar',
      landmark: 'Near Cool Joint',
      pincode: '560041',
      lat: 12.925,
      lng: 77.593,
    });
    expect(parsed).toEqual({
      label: 'Home',
      addressLine: '42, 4th Cross, Jayanagar',
      landmark: 'Near Cool Joint',
      pincode: '560041',
      lat: 12.925,
      lng: 77.593,
    });
    expect(buildExternalMapsUrl(12.925, 77.593)).toBe(
      'https://www.openstreetmap.org/?mlat=12.925000&mlon=77.593000#map=17/12.925000/77.593000',
    );
    expect(buildExternalMapsUrl(999, 0)).toBeNull();
  });
});
