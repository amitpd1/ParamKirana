import type { FulfillmentType, OrderStatus } from '@paramkirana/shared';

export const DOMAIN_EVENTS = {
  ORDER_PLACED: 'order.placed',
  ORDER_STATUS_CHANGED: 'order.status_changed',
  ORDER_ITEMS_UPDATED: 'order.items_updated',
  ORDER_ESCALATION_CANCEL: 'order.escalation_cancel',
  STORE_FLAGS_UPDATED: 'store.flags_updated',
} as const;

export interface OrderPlacedEvent {
  orderId: string;
  orderNumber: string;
  storeId: string;
  totalPaise: number;
  itemCount: number;
  fulfillmentType: FulfillmentType;
  placedAt: string;
}

export interface OrderStatusChangedEvent {
  orderId: string;
  storeId: string;
  previousStatus: OrderStatus;
  status: OrderStatus;
  totalPaise: number;
  estimatedReadyMinutes?: number;
  updatedAt: string;
}

export interface OrderItemChangeSummary {
  orderItemId: string;
  nameEn: string;
  quantity: number;
  lineTotalPaise: number;
}

export interface OrderItemsUpdatedEvent {
  orderId: string;
  storeId: string;
  removedItems: OrderItemChangeSummary[];
  adjustedItems: OrderItemChangeSummary[];
  newTotalPaise: number;
  updatedAt: string;
}

export interface OrderEscalationCancelEvent {
  orderId: string;
  storeId: string;
  reason: 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'DECLINED_TIMEOUT';
  cancelledAt: string;
}

export interface StoreFlagsUpdatedEvent {
  storeId?: string;
  flags: Record<string, unknown>;
}
