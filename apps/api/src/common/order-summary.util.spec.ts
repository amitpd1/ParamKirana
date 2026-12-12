import { describe, expect, it } from 'vitest';
import {
  type OrderSummaryInput,
  computeDailyOrderSummary,
  computeTodayStoreSummary,
} from './order-summary.util';

describe('order-summary.util (single source of truth)', () => {
  it('excludes unaccepted PLACED orders from grossSalesPaise and pendingPayments in both summaries', () => {
    const orders: OrderSummaryInput[] = [
      { status: 'PLACED', totalPaise: 12_000, paymentStatus: 'PENDING' },
      { status: 'ACCEPTED', totalPaise: 15_000, paymentStatus: 'PENDING' },
      { status: 'READY', totalPaise: 8_000, paymentStatus: 'PENDING' },
      { status: 'OUT_FOR_DELIVERY', totalPaise: 20_000, paymentStatus: 'RECEIVED' },
      { status: 'DELIVERED', totalPaise: 25_000, paymentStatus: 'RECEIVED' },
      { status: 'REJECTED', totalPaise: 9_000, paymentStatus: 'PENDING' },
      { status: 'DECLINED_TIMEOUT', totalPaise: 6_000, paymentStatus: 'PENDING' },
      { status: 'CANCELLED', totalPaise: 4_000, paymentStatus: 'PENDING' },
    ];

    const daily = computeDailyOrderSummary('2026-12-11', orders);
    const storeToday = computeTodayStoreSummary('2026-12-11', orders);

    expect(daily).toEqual({
      dateIst: '2026-12-11',
      totalOrders: 8,
      placedOrders: 1,
      acceptedOrders: 1,
      readyOrders: 1,
      outForDeliveryOrders: 1,
      deliveredOrders: 1,
      rejectedOrders: 1,
      declinedTimeoutOrders: 1,
      cancelledOrders: 1,
      grossSalesPaise: 68_000, // 15k + 8k + 20k + 25k (excludes 12k PLACED and terminal failures)
      deliveredSalesPaise: 25_000,
      confirmedPaymentsPaise: 45_000, // 20k + 25k
      pendingPaymentsCount: 2, // ACCEPTED + READY (excludes PLACED)
      pendingPaymentsPaise: 23_000, // 15k + 8k
    });

    expect(storeToday).toEqual({
      dateIst: '2026-12-11',
      totalOrders: 8,
      pendingOrders: 1,
      acceptedOrders: 3, // ACCEPTED + READY + OUT_FOR_DELIVERY
      deliveredOrders: 1,
      rejectedOrCancelledOrders: 3, // REJECTED + DECLINED_TIMEOUT + CANCELLED
      grossSalesPaise: daily.grossSalesPaise,
      pendingPaymentsCount: daily.pendingPaymentsCount,
    });
  });
});
