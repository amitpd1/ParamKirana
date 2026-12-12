import type { OrderStatus } from '@paramkirana/shared';

export type OrderPaymentStatus = 'PENDING' | 'RECEIVED';

export interface OrderSummaryInput {
  status: OrderStatus;
  totalPaise: number;
  paymentStatus: OrderPaymentStatus;
}

export interface DailyOrderSummary {
  dateIst: string;
  totalOrders: number;
  placedOrders: number;
  acceptedOrders: number;
  readyOrders: number;
  outForDeliveryOrders: number;
  deliveredOrders: number;
  rejectedOrders: number;
  declinedTimeoutOrders: number;
  cancelledOrders: number;
  grossSalesPaise: number;
  deliveredSalesPaise: number;
  confirmedPaymentsPaise: number;
  pendingPaymentsCount: number;
  pendingPaymentsPaise: number;
}

export interface TodayStoreSummary {
  dateIst: string;
  totalOrders: number;
  pendingOrders: number;
  acceptedOrders: number;
  deliveredOrders: number;
  rejectedOrCancelledOrders: number;
  grossSalesPaise: number;
  pendingPaymentsCount: number;
}

const ACCEPTED_OR_BEYOND_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'ACCEPTED',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

/**
 * Single source of truth for daily order KPIs across both /owner/store and /owner/summary/daily.
 * Unaccepted (PLACED) orders are tracked in placedOrders/pendingOrders but excluded from
 * grossSalesPaise and pendingPayments until the store accepts them.
 */
export function computeDailyOrderSummary(
  dateIst: string,
  orders: ReadonlyArray<OrderSummaryInput>,
): DailyOrderSummary {
  const summary: DailyOrderSummary = {
    dateIst,
    totalOrders: orders.length,
    placedOrders: 0,
    acceptedOrders: 0,
    readyOrders: 0,
    outForDeliveryOrders: 0,
    deliveredOrders: 0,
    rejectedOrders: 0,
    declinedTimeoutOrders: 0,
    cancelledOrders: 0,
    grossSalesPaise: 0,
    deliveredSalesPaise: 0,
    confirmedPaymentsPaise: 0,
    pendingPaymentsCount: 0,
    pendingPaymentsPaise: 0,
  };

  for (const order of orders) {
    switch (order.status) {
      case 'PLACED':
        summary.placedOrders += 1;
        break;
      case 'ACCEPTED':
        summary.acceptedOrders += 1;
        break;
      case 'READY':
        summary.readyOrders += 1;
        break;
      case 'OUT_FOR_DELIVERY':
        summary.outForDeliveryOrders += 1;
        break;
      case 'DELIVERED':
        summary.deliveredOrders += 1;
        summary.deliveredSalesPaise += order.totalPaise;
        break;
      case 'REJECTED':
        summary.rejectedOrders += 1;
        break;
      case 'DECLINED_TIMEOUT':
        summary.declinedTimeoutOrders += 1;
        break;
      case 'CANCELLED':
        summary.cancelledOrders += 1;
        break;
    }

    if (ACCEPTED_OR_BEYOND_STATUSES.has(order.status)) {
      summary.grossSalesPaise += order.totalPaise;
      if (order.paymentStatus === 'RECEIVED') {
        summary.confirmedPaymentsPaise += order.totalPaise;
      } else {
        summary.pendingPaymentsCount += 1;
        summary.pendingPaymentsPaise += order.totalPaise;
      }
    }
  }

  return summary;
}

export function computeTodayStoreSummary(
  dateIst: string,
  orders: ReadonlyArray<OrderSummaryInput>,
): TodayStoreSummary {
  const daily = computeDailyOrderSummary(dateIst, orders);
  return {
    dateIst: daily.dateIst,
    totalOrders: daily.totalOrders,
    pendingOrders: daily.placedOrders,
    acceptedOrders: daily.acceptedOrders + daily.readyOrders + daily.outForDeliveryOrders,
    deliveredOrders: daily.deliveredOrders,
    rejectedOrCancelledOrders:
      daily.rejectedOrders + daily.declinedTimeoutOrders + daily.cancelledOrders,
    grossSalesPaise: daily.grossSalesPaise,
    pendingPaymentsCount: daily.pendingPaymentsCount,
  };
}
