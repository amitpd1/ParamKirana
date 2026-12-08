import { describe, expect, it } from 'vitest';
import {
  FULFILLMENT_TYPES,
  InvalidOrderTransitionError,
  ORDER_ACTOR_ROLES,
  ORDER_STATUSES,
  assertTransition,
  canTransition,
  isEditableStatus,
  isTerminalStatus,
  type FulfillmentType,
  type OrderActorRole,
  type OrderStatus,
} from './order-state.js';

describe('Order State Machine (exhaustive transition matrix)', () => {
  const allowedKeys = new Set<string>([
    // From PLACED
    'PLACED->ACCEPTED:OWNER:DELIVERY',
    'PLACED->ACCEPTED:OWNER:PICKUP',
    'PLACED->ACCEPTED:STAFF:DELIVERY',
    'PLACED->ACCEPTED:STAFF:PICKUP',
    'PLACED->REJECTED:OWNER:DELIVERY',
    'PLACED->REJECTED:OWNER:PICKUP',
    'PLACED->REJECTED:STAFF:DELIVERY',
    'PLACED->REJECTED:STAFF:PICKUP',
    'PLACED->CANCELLED:CUSTOMER:DELIVERY',
    'PLACED->CANCELLED:CUSTOMER:PICKUP',
    'PLACED->CANCELLED:OWNER:DELIVERY',
    'PLACED->CANCELLED:OWNER:PICKUP',
    'PLACED->CANCELLED:STAFF:DELIVERY',
    'PLACED->CANCELLED:STAFF:PICKUP',
    'PLACED->DECLINED_TIMEOUT:SYSTEM:DELIVERY',
    'PLACED->DECLINED_TIMEOUT:SYSTEM:PICKUP',

    // From ACCEPTED
    'ACCEPTED->READY:OWNER:DELIVERY',
    'ACCEPTED->READY:OWNER:PICKUP',
    'ACCEPTED->READY:STAFF:DELIVERY',
    'ACCEPTED->READY:STAFF:PICKUP',
    'ACCEPTED->CANCELLED:OWNER:DELIVERY',
    'ACCEPTED->CANCELLED:OWNER:PICKUP',
    'ACCEPTED->CANCELLED:STAFF:DELIVERY',
    'ACCEPTED->CANCELLED:STAFF:PICKUP',

    // From READY
    'READY->OUT_FOR_DELIVERY:OWNER:DELIVERY',
    'READY->OUT_FOR_DELIVERY:STAFF:DELIVERY',
    'READY->DELIVERED:OWNER:PICKUP',
    'READY->DELIVERED:STAFF:PICKUP',
    'READY->CANCELLED:OWNER:DELIVERY',
    'READY->CANCELLED:OWNER:PICKUP',
    'READY->CANCELLED:STAFF:DELIVERY',
    'READY->CANCELLED:STAFF:PICKUP',

    // From OUT_FOR_DELIVERY
    'OUT_FOR_DELIVERY->DELIVERED:OWNER:DELIVERY',
    'OUT_FOR_DELIVERY->DELIVERED:OWNER:PICKUP',
    'OUT_FOR_DELIVERY->DELIVERED:STAFF:DELIVERY',
    'OUT_FOR_DELIVERY->DELIVERED:STAFF:PICKUP',
    'OUT_FOR_DELIVERY->DELIVERED:DELIVERY_HELPER:DELIVERY',
    'OUT_FOR_DELIVERY->DELIVERED:DELIVERY_HELPER:PICKUP',
    'OUT_FOR_DELIVERY->CANCELLED:OWNER:DELIVERY',
    'OUT_FOR_DELIVERY->CANCELLED:OWNER:PICKUP',
    'OUT_FOR_DELIVERY->CANCELLED:STAFF:DELIVERY',
    'OUT_FOR_DELIVERY->CANCELLED:STAFF:PICKUP',
  ]);

  it('validates every single (from, to, actor, fulfillmentType) combination', () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        for (const actor of ORDER_ACTOR_ROLES) {
          for (const fulfillment of FULFILLMENT_TYPES) {
            const key = `${from}->${to}:${actor}:${fulfillment}`;
            const expected = allowedKeys.has(key);
            expect(
              canTransition(
                from as OrderStatus,
                to as OrderStatus,
                actor as OrderActorRole,
                fulfillment as FulfillmentType,
              ),
              `Failed on ${key}`,
            ).toBe(expected);
          }
        }
      }
    }
  });

  it('throws InvalidOrderTransitionError on invalid transitions', () => {
    expect(() => assertTransition('ACCEPTED', 'CANCELLED', 'CUSTOMER', 'DELIVERY')).toThrow(
      InvalidOrderTransitionError,
    );
    expect(() => assertTransition('READY', 'DELIVERED', 'OWNER', 'DELIVERY')).toThrow(
      InvalidOrderTransitionError,
    );
    expect(() => assertTransition('READY', 'OUT_FOR_DELIVERY', 'OWNER', 'PICKUP')).toThrow(
      InvalidOrderTransitionError,
    );
    expect(() => assertTransition('DELIVERED', 'CANCELLED', 'OWNER', 'DELIVERY')).toThrow(
      InvalidOrderTransitionError,
    );
  });

  it('marks terminal and editable states accurately', () => {
    expect(isTerminalStatus('DELIVERED')).toBe(true);
    expect(isTerminalStatus('REJECTED')).toBe(true);
    expect(isTerminalStatus('DECLINED_TIMEOUT')).toBe(true);
    expect(isTerminalStatus('CANCELLED')).toBe(true);
    expect(isTerminalStatus('PLACED')).toBe(false);
    expect(isTerminalStatus('ACCEPTED')).toBe(false);

    expect(isEditableStatus('ACCEPTED')).toBe(true);
    expect(isEditableStatus('PLACED')).toBe(false);
    expect(isEditableStatus('READY')).toBe(false);
  });
});
