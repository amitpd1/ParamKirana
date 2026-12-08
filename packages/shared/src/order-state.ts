import { z } from 'zod';

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'REJECTED',
  'DECLINED_TIMEOUT',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const OrderStatusSchema = z.enum(ORDER_STATUSES);

export const ORDER_ACTOR_ROLES = [
  'CUSTOMER',
  'OWNER',
  'STAFF',
  'SYSTEM',
  'DELIVERY_HELPER',
] as const;

export type OrderActorRole = (typeof ORDER_ACTOR_ROLES)[number];
export const OrderActorRoleSchema = z.enum(ORDER_ACTOR_ROLES);

export const FULFILLMENT_TYPES = ['DELIVERY', 'PICKUP'] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number];
export const FulfillmentTypeSchema = z.enum(FULFILLMENT_TYPES);

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'DELIVERED',
  'REJECTED',
  'DECLINED_TIMEOUT',
  'CANCELLED',
]);

export function isTerminalStatus(status: OrderStatus): boolean {
  return TERMINAL_ORDER_STATUSES.has(status);
}

export function isEditableStatus(status: OrderStatus): boolean {
  return status === 'ACCEPTED';
}

/**
 * Canonical order state transitions per PLAN.md & Spec 01.
 * No other file may redefine allowed order transitions.
 */
export function canTransition(
  from: OrderStatus,
  to: OrderStatus,
  actor: OrderActorRole,
  fulfillmentType: FulfillmentType,
): boolean {
  if (from === to || isTerminalStatus(from)) {
    return false;
  }

  switch (from) {
    case 'PLACED': {
      if (to === 'ACCEPTED' || to === 'REJECTED') {
        return actor === 'OWNER' || actor === 'STAFF';
      }
      if (to === 'CANCELLED') {
        return actor === 'CUSTOMER' || actor === 'OWNER' || actor === 'STAFF';
      }
      if (to === 'DECLINED_TIMEOUT') {
        return actor === 'SYSTEM';
      }
      return false;
    }

    case 'ACCEPTED': {
      if (to === 'READY' || to === 'CANCELLED') {
        return actor === 'OWNER' || actor === 'STAFF';
      }
      return false;
    }

    case 'READY': {
      if (to === 'OUT_FOR_DELIVERY') {
        return fulfillmentType === 'DELIVERY' && (actor === 'OWNER' || actor === 'STAFF');
      }
      if (to === 'DELIVERED') {
        return fulfillmentType === 'PICKUP' && (actor === 'OWNER' || actor === 'STAFF');
      }
      if (to === 'CANCELLED') {
        return actor === 'OWNER' || actor === 'STAFF';
      }
      return false;
    }

    case 'OUT_FOR_DELIVERY': {
      if (to === 'DELIVERED') {
        return actor === 'OWNER' || actor === 'STAFF' || actor === 'DELIVERY_HELPER';
      }
      if (to === 'CANCELLED') {
        return actor === 'OWNER' || actor === 'STAFF';
      }
      return false;
    }

    default:
      return false;
  }
}

export class InvalidOrderTransitionError extends Error {
  public readonly code = 'INVALID_ORDER_TRANSITION';

  constructor(
    public readonly from: OrderStatus,
    public readonly to: OrderStatus,
    public readonly actor: OrderActorRole,
    public readonly fulfillmentType: FulfillmentType,
  ) {
    super(
      `Invalid order transition from ${from} to ${to} by ${actor} for ${fulfillmentType}`,
    );
    this.name = 'InvalidOrderTransitionError';
  }
}

export function assertTransition(
  from: OrderStatus,
  to: OrderStatus,
  actor: OrderActorRole,
  fulfillmentType: FulfillmentType,
): void {
  if (!canTransition(from, to, actor, fulfillmentType)) {
    throw new InvalidOrderTransitionError(from, to, actor, fulfillmentType);
  }
}
