import type { FulfillmentType, OrderStatus } from '@paramkirana/shared';

export const DOMAIN_EVENTS = {
  ORDER_PLACED: 'order.placed',
  ORDER_STATUS_CHANGED: 'order.status_changed',
  ORDER_ITEMS_UPDATED: 'order.items_updated',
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

export interface OrderItemsUpdatedEvent {
  orderId: string;
  storeId: string;
  newTotalPaise: number;
  updatedAt: string;
}

export interface StoreFlagsUpdatedEvent {
  storeId?: string;
  flags: Record<string, unknown>;
}
