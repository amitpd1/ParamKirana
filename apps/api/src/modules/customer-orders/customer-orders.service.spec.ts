import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CancelOrderSchema,
  DEFAULT_STORE_HOURS,
  type FulfillmentType,
  type OrderStatus,
  PlaceOrderSchema,
} from '@paramkirana/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import type { PrismaService } from '../../common/prisma.service';
import { DOMAIN_EVENTS } from '../../events/domain-events';
import { CustomerOrdersService } from './customer-orders.service';
import { buildUpiIntentUri } from './upi-intent.util';

interface MockOrderProduct {
  id: string;
  storeId: string;
  customNameEn: string | null;
  customNameKn: string | null;
  pricePaise: number;
  mrpPaise: number;
  unitType: 'PACKED' | 'LOOSE_WEIGHT';
  weightStepsGrams: number[];
  inStock: boolean;
  reviewStatus: 'APPROVED';
  masterProduct: {
    nameEn: string;
    nameKn: string;
    status: 'ACTIVE';
    isRestricted: boolean;
  } | null;
  category: { isRestricted: boolean };
}

interface MockStoredOrder {
  id: string;
  orderNumber: string;
  storeId: string;
  customerUserId: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: 'CASH' | 'UPI_DIRECT';
  paymentStatus: 'PENDING' | 'RECEIVED';
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  addressSnapshotJson: unknown;
  pickupCode: string | null;
  estimatedReadyMinutes: number | null;
  customerNote: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  completedAt: Date | null;
  items: Array<{
    id: string;
    storeId: string;
    storeProductId: string;
    nameSnapshotEn: string;
    nameSnapshotKn: string | null;
    unitPricePaise: number;
    quantity: number;
    weightGrams: number | null;
    lineTotalPaise: number;
    status: 'ACTIVE' | 'UNAVAILABLE_REMOVED' | 'QUANTITY_ADJUSTED';
  }>;
  events: Array<{
    id: string;
    orderId: string;
    storeId: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    actorUserId: string | null;
    actorType: string;
    reason: string | null;
    createdAt: Date;
  }>;
}

function createCustomerOrdersHarness(options?: {
  isCustomerBlocked?: boolean;
  isOpenNow?: boolean;
  hoursJson?: unknown;
  deliveryPincodes?: string[];
}) {
  const storeId = randomUUID();
  const customerAId = randomUUID();
  const customerBId = randomUUID();

  const store = {
    id: storeId,
    slug: 'ravi-stores',
    name: 'Ravi Kirana Stores',
    logoUrl: null,
    phone: '+919876543210',
    whatsappOptIn: true,
    whatsappNumber: '+919876543210',
    addressLine: '12th Main, Malleshwaram',
    landmark: 'Near Ganapathi Temple',
    city: 'Bengaluru',
    pincode: '560003',
    upiId: 'ravistores@upi',
    upiPayeeName: 'Ravi Kirana',
    status: 'LIVE' as const,
    isOpenNow: options?.isOpenNow ?? true,
    hoursJson: options?.hoursJson ?? {},
    supportsPickup: true,
    supportsDelivery: true,
    deliveryPincodes: options?.deliveryPincodes ?? ['560003', '560055'],
    minOrderPaise: 10_000,
    deliveryFeePaise: 2_000,
    freeDeliveryAbovePaise: 50_000,
  };

  const productDal: MockOrderProduct = {
    id: randomUUID(),
    storeId,
    customNameEn: null,
    customNameKn: null,
    pricePaise: 18_000,
    mrpPaise: 19_000,
    unitType: 'LOOSE_WEIGHT',
    weightStepsGrams: [250, 500, 1000],
    inStock: true,
    reviewStatus: 'APPROVED',
    masterProduct: {
      nameEn: 'Toor Dal',
      nameKn: 'ತೊಗರಿ ಬೇಳೆ',
      status: 'ACTIVE',
      isRestricted: false,
    },
    category: { isRestricted: false },
  };

  const productAtta: MockOrderProduct = {
    id: randomUUID(),
    storeId,
    customNameEn: null,
    customNameKn: null,
    pricePaise: 6_200,
    mrpPaise: 6_500,
    unitType: 'PACKED',
    weightStepsGrams: [],
    inStock: true,
    reviewStatus: 'APPROVED',
    masterProduct: {
      nameEn: 'Chakki Atta 1 kg',
      nameKn: 'ಗೋಧಿ ಹಿಟ್ಟು',
      status: 'ACTIVE',
      isRestricted: false,
    },
    category: { isRestricted: false },
  };

  const products = new Map<string, MockOrderProduct>([
    [productDal.id, productDal],
    [productAtta.id, productAtta],
  ]);

  const orders = new Map<string, MockStoredOrder>();
  const storeCustomerState = {
    id: randomUUID(),
    isBlocked: options?.isCustomerBlocked ?? false,
    orderCount: 0,
  };
  let cartCleared = false;
  let reorderCartItemsCount = 0;

  const prisma = {
    withSystem: vi.fn(async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        user: {
          findUnique: vi.fn(async (args: { where: { id: string } }) => ({
            id: args.where.id,
            deletedAt: null,
          })),
        },
        store: {
          findUnique: vi.fn(async (args: { where: { slug: string } }) =>
            args.where.slug === store.slug ? store : null,
          ),
        },
        order: {
          findMany: vi.fn(async (args: { where: { customerUserId: string } }) =>
            Array.from(orders.values())
              .filter((o) => o.customerUserId === args.where.customerUserId)
              .map((o) => ({ ...o, store })),
          ),
          findFirst: vi.fn(async (args: { where: { id: string; customerUserId: string } }) => {
            const found = orders.get(args.where.id);
            if (!found || found.customerUserId !== args.where.customerUserId) {
              return null;
            }
            return { ...found, store };
          }),
        },
      };
      return fn(tx);
    }),
    withStore: vi.fn(async <T>(sid: string, fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        storeCustomer: {
          findFirst: vi.fn(async () => storeCustomerState),
          update: vi.fn(async () => {
            storeCustomerState.orderCount += 1;
            return storeCustomerState;
          }),
          create: vi.fn(async () => {
            storeCustomerState.orderCount += 1;
            return storeCustomerState;
          }),
        },
        storeProduct: {
          findMany: vi.fn(async (args: { where: { storeId: string; id: { in: string[] } } }) => {
            const allow = new Set(args.where.id.in);
            return Array.from(products.values()).filter((p) => p.storeId === sid && allow.has(p.id));
          }),
        },
        order: {
          create: vi.fn(
            async (args: {
              data: {
                orderNumber: string;
                storeId: string;
                customerUserId: string;
                status: OrderStatus;
                fulfillmentType: FulfillmentType;
                paymentMethod: 'CASH' | 'UPI_DIRECT';
                paymentStatus: 'PENDING';
                subtotalPaise: number;
                deliveryFeePaise: number;
                totalPaise: number;
                addressSnapshotJson: unknown;
                pickupCode: string | null;
                customerNote: string | null;
                items: { create: Array<Omit<MockStoredOrder['items'][number], 'id'>> };
                events: {
                  create: {
                    storeId: string;
                    fromStatus: OrderStatus | null;
                    toStatus: OrderStatus;
                    actorUserId: string | null;
                    actorType: string;
                  };
                };
              };
            }) => {
              const id = randomUUID();
              const now = new Date();
              const stored: MockStoredOrder = {
                id,
                orderNumber: args.data.orderNumber,
                storeId: args.data.storeId,
                customerUserId: args.data.customerUserId,
                status: args.data.status,
                fulfillmentType: args.data.fulfillmentType,
                paymentMethod: args.data.paymentMethod,
                paymentStatus: args.data.paymentStatus,
                subtotalPaise: args.data.subtotalPaise,
                deliveryFeePaise: args.data.deliveryFeePaise,
                totalPaise: args.data.totalPaise,
                addressSnapshotJson: args.data.addressSnapshotJson,
                pickupCode: args.data.pickupCode,
                estimatedReadyMinutes: null,
                customerNote: args.data.customerNote,
                placedAt: now,
                acceptedAt: null,
                completedAt: null,
                items: args.data.items.create.map((i) => ({ ...i, id: randomUUID() })),
                events: [
                  {
                    id: randomUUID(),
                    orderId: id,
                    storeId: args.data.events.create.storeId,
                    fromStatus: args.data.events.create.fromStatus,
                    toStatus: args.data.events.create.toStatus,
                    actorUserId: args.data.events.create.actorUserId,
                    actorType: args.data.events.create.actorType,
                    reason: null,
                    createdAt: now,
                  },
                ],
              };
              orders.set(id, stored);
              return stored;
            },
          ),
          updateMany: vi.fn(
            async (args: {
              where: { id: string; storeId: string; customerUserId: string; status: OrderStatus };
              data: { status: OrderStatus; completedAt: Date };
            }) => {
              const found = orders.get(args.where.id);
              if (
                !found ||
                found.storeId !== args.where.storeId ||
                found.customerUserId !== args.where.customerUserId ||
                found.status !== args.where.status
              ) {
                return { count: 0 };
              }
              found.status = args.data.status;
              found.completedAt = args.data.completedAt;
              return { count: 1 };
            },
          ),
        },
        orderEvent: {
          create: vi.fn(
            async (args: {
              data: {
                orderId: string;
                storeId: string;
                fromStatus: OrderStatus;
                toStatus: OrderStatus;
                actorUserId: string;
                actorType: string;
                reason: string;
              };
            }) => {
              const found = orders.get(args.data.orderId);
              found?.events.push({
                id: randomUUID(),
                ...args.data,
                createdAt: new Date(),
              });
              return args.data;
            },
          ),
        },
        cart: {
          findFirst: vi.fn(async () => ({ id: 'existing-cart-id' })),
          update: vi.fn(async () => ({})),
          create: vi.fn(async () => ({ id: randomUUID() })),
        },
        cartItem: {
          deleteMany: vi.fn(async () => {
            cartCleared = true;
            return { count: 1 };
          }),
          createMany: vi.fn(async (args: { data: unknown[] }) => {
            reorderCartItemsCount = args.data.length;
            return { count: args.data.length };
          }),
        },
      };
      return fn(tx);
    }),
  } as unknown as PrismaService;

  const eventEmitter = new EventEmitter2();
  const service = new CustomerOrdersService(prisma, eventEmitter);

  const actorA: AccessTokenPayload = { sub: customerAId, role: 'CUSTOMER', deviceId: 'web-a' };
  const actorB: AccessTokenPayload = { sub: customerBId, role: 'CUSTOMER', deviceId: 'web-b' };

  return {
    store,
    productDal,
    productAtta,
    orders,
    storeCustomerState,
    eventEmitter,
    service,
    actorA,
    actorB,
    getCartCleared: () => cartCleared,
    getReorderCartItemsCount: () => reorderCartItemsCount,
  };
}

describe('upi-intent.util & CustomerOrdersService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats direct-to-store UPI intent URI and returns null when upiId is missing', () => {
    const uri = buildUpiIntentUri({
      upiId: 'ravistores@upi',
      payeeName: 'Ravi Kirana',
      amountPaise: 15250,
      orderNumber: 'PK-20261218-123456',
    });
    expect(uri).toContain('upi://pay?');
    expect(uri).toContain('pa=ravistores%40upi');
    expect(uri).toContain('am=152.50');
    expect(uri).toContain('cu=INR');

    expect(
      buildUpiIntentUri({
        upiId: null,
        payeeName: 'Ravi Kirana',
        amountPaise: 15250,
        orderNumber: 'PK-20261218-123456',
      }),
    ).toBeNull();
  });

  it('places order in a single transaction, emits OrderPlacedEvent without blocking on slow notifications, and includes UPI intent URI', async () => {
    const loggerSpy = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined as never);
    const {
      productDal,
      productAtta,
      storeCustomerState,
      eventEmitter,
      service,
      actorA,
      getCartCleared,
    } = createCustomerOrdersHarness();

    let receivedPlacedEvent: unknown = null;
    eventEmitter.on(DOMAIN_EVENTS.ORDER_PLACED, async (payload) => {
      receivedPlacedEvent = payload;
      // Simulate slow downstream notification/BullMQ work (250ms).
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    const startMs = Date.now();
    const res = await service.placeOrder(
      actorA,
      'ravi-stores',
      PlaceOrderSchema.parse({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'UPI_DIRECT',
        items: [
          { storeProductId: productDal.id, quantity: 1, selectedWeightGrams: 500 },
          { storeProductId: productAtta.id, quantity: 1 },
        ],
      }),
    );
    const elapsedMs = Date.now() - startMs;

    // Must return immediately without waiting for the 250ms notification listener!
    expect(elapsedMs).toBeLessThan(150);
    expect(receivedPlacedEvent).toBeDefined();

    // Verify authoritative DB totals: 500g Toor Dal (9000) + 1x Atta (6200) = 15200 paise, PICKUP fee = 0.
    expect(res.order.status).toBe('PLACED');
    expect(res.order.subtotalPaise).toBe(15_200);
    expect(res.order.deliveryFeePaise).toBe(0);
    expect(res.order.totalPaise).toBe(15_200);
    expect(res.order.pickupCode).toMatch(/^\d{4}$/);
    expect(res.order.events).toHaveLength(1);
    expect(res.order.events[0]?.toStatus).toBe('PLACED');
    expect(res.order.upiIntentUri).toContain('upi://pay?');
    expect(res.order.upiIntentUri).toContain('am=152.00');
    expect(storeCustomerState.orderCount).toBe(1);
    expect(getCartCleared()).toBe(true);

    // Zero PII logged on order placement.
    const orderLog = loggerSpy.mock.calls.find(
      (call) => (call[0] as Record<string, unknown>)['event'] === 'customer_order_placed',
    );
    expect(orderLog).toBeDefined();
    const payload = orderLog?.[0] as Record<string, unknown>;
    expect(payload['phone']).toBeUndefined();
    expect(payload['address']).toBeUndefined();
  });

  it('rejects blocked customers and unserviceable delivery pincodes', async () => {
    const blocked = createCustomerOrdersHarness({ isCustomerBlocked: true });
    await expect(
      blocked.service.placeOrder(
        blocked.actorA,
        'ravi-stores',
        PlaceOrderSchema.parse({
          fulfillmentType: 'PICKUP',
          paymentMethod: 'CASH',
          items: [{ storeProductId: blocked.productAtta.id, quantity: 2 }],
        }),
      ),
    ).rejects.toThrow(ForbiddenException);

    const open = createCustomerOrdersHarness();
    await expect(
      open.service.placeOrder(
        open.actorA,
        'ravi-stores',
        PlaceOrderSchema.parse({
          fulfillmentType: 'DELIVERY',
          paymentMethod: 'CASH',
          items: [{ storeProductId: open.productAtta.id, quantity: 2 }],
          deliveryAddress: {
            label: 'Home',
            addressLine: '100 Feet Road, Indiranagar',
            landmark: 'Near Metro',
            pincode: '560038', // Not in store deliveryPincodes ['560003', '560055']
          },
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    // Store with empty deliveryPincodes still restricts delivery to its own store.pincode (560003).
    const ownPincodeOnly = createCustomerOrdersHarness({ deliveryPincodes: [] });
    await expect(
      ownPincodeOnly.service.placeOrder(
        ownPincodeOnly.actorA,
        'ravi-stores',
        PlaceOrderSchema.parse({
          fulfillmentType: 'DELIVERY',
          paymentMethod: 'CASH',
          items: [{ storeProductId: ownPincodeOnly.productAtta.id, quantity: 2 }],
          deliveryAddress: {
            label: 'Home',
            addressLine: 'Other Pincode Street',
            landmark: 'Near Mall',
            pincode: '560099',
          },
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    const samePincodeOrder = await ownPincodeOnly.service.placeOrder(
      ownPincodeOnly.actorA,
      'ravi-stores',
      PlaceOrderSchema.parse({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'CASH',
        items: [{ storeProductId: ownPincodeOnly.productAtta.id, quantity: 2 }],
        deliveryAddress: {
          label: 'Home',
          addressLine: '12th Main, Malleshwaram',
          landmark: 'Near Temple',
          pincode: '560003',
        },
      }),
    );
    expect(samePincodeOrder.order.status).toBe('PLACED');

    // Manually closed store rejects orders with 409 Conflict.
    const manuallyClosed = createCustomerOrdersHarness({ isOpenNow: false });
    await expect(
      manuallyClosed.service.placeOrder(
        manuallyClosed.actorA,
        'ravi-stores',
        PlaceOrderSchema.parse({
          fulfillmentType: 'PICKUP',
          paymentMethod: 'CASH',
          items: [{ storeProductId: manuallyClosed.productAtta.id, quantity: 1 }],
        }),
      ),
    ).rejects.toThrow(ConflictException);

    // Store outside IST scheduled operating hours (23:00 IST = 17:30 UTC; DEFAULT_STORE_HOURS closes at 22:00 IST) rejects orders.
    const afterHours = createCustomerOrdersHarness({
      isOpenNow: true,
      hoursJson: DEFAULT_STORE_HOURS,
    });
    await expect(
      afterHours.service.placeOrder(
        afterHours.actorA,
        'ravi-stores',
        PlaceOrderSchema.parse({
          fulfillmentType: 'PICKUP',
          paymentMethod: 'CASH',
          items: [{ storeProductId: afterHours.productAtta.id, quantity: 1 }],
        }),
        new Date('2026-12-18T17:30:00Z'),
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces cross-customer isolation and atomic customer cancel (succeeds on PLACED, fails 409 on ACCEPTED)', async () => {
    const { productAtta, orders, eventEmitter, service, actorA, actorB } =
      createCustomerOrdersHarness();

    const cancelledEscalations: unknown[] = [];
    eventEmitter.on(DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL, (ev) => cancelledEscalations.push(ev));

    const placed = await service.placeOrder(
      actorA,
      'ravi-stores',
      PlaceOrderSchema.parse({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        items: [{ storeProductId: productAtta.id, quantity: 2 }],
      }),
    );

    // Cross-customer isolation: Customer B cannot read, cancel, or reorder Customer A's order.
    await expect(service.getCustomerOrderDetail(actorB, placed.order.id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.cancelOrder(actorB, placed.order.id, CancelOrderSchema.parse({})),
    ).rejects.toThrow(NotFoundException);
    await expect(service.reorderFromPastOrder(actorB, placed.order.id)).rejects.toThrow(
      NotFoundException,
    );

    // Customer A cancels while PLACED -> succeeds & emits escalation cancellation.
    const cancelRes = await service.cancelOrder(
      actorA,
      placed.order.id,
      CancelOrderSchema.parse({ reason: 'Changed my mind' }),
    );
    expect(cancelRes.status).toBe('CANCELLED');
    expect(cancelledEscalations).toHaveLength(1);
    expect(orders.get(placed.order.id)?.events.map((e) => e.toStatus)).toEqual([
      'PLACED',
      'CANCELLED',
    ]);

    // Place a second order, transition it to ACCEPTED (simulating owner accept), verify 409 Conflict!
    const second = await service.placeOrder(
      actorA,
      'ravi-stores',
      PlaceOrderSchema.parse({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        items: [{ storeProductId: productAtta.id, quantity: 2 }],
      }),
    );
    orders.get(second.order.id)!.status = 'ACCEPTED';

    await expect(
      service.cancelOrder(actorA, second.order.id, CancelOrderSchema.parse({})),
    ).rejects.toThrow(ConflictException);
  });

  it('computes reorder diff for out-of-stock and price-changed items and populates cart', async () => {
    const {
      productDal,
      productAtta,
      service,
      actorA,
      getReorderCartItemsCount,
    } = createCustomerOrdersHarness();

    const placed = await service.placeOrder(
      actorA,
      'ravi-stores',
      PlaceOrderSchema.parse({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        items: [
          { storeProductId: productDal.id, quantity: 1, selectedWeightGrams: 500 },
          { storeProductId: productAtta.id, quantity: 2 },
        ],
      }),
    );

    // Simulate store updating catalog before customer reorders:
    // - Atta goes out of stock
    // - Toor Dal price increases from ₹180/kg to ₹200/kg (500g goes from 9000 -> 10000 paise)
    productAtta.inStock = false;
    productDal.pricePaise = 20_000;

    const reorder = await service.reorderFromPastOrder(actorA, placed.order.id);
    expect(reorder.availableItems).toHaveLength(1);
    expect(reorder.availableItems[0]).toMatchObject({
      storeProductId: productDal.id,
      previousUnitPricePaise: 9_000,
      currentUnitPricePaise: 10_000,
      priceChanged: true,
      priceDeltaPaise: 1_000,
    });
    expect(reorder.unavailableItems).toEqual([
      {
        storeProductId: productAtta.id,
        nameSnapshotEn: 'Chakki Atta 1 kg',
        nameSnapshotKn: 'ಗೋಧಿ ಹಿಟ್ಟು',
        quantity: 2,
        weightGrams: null,
        reason: 'OUT_OF_STOCK',
      },
    ]);
    expect(reorder.priceChangedItems).toEqual([
      {
        storeProductId: productDal.id,
        nameEn: 'Toor Dal',
        previousUnitPricePaise: 9_000,
        currentUnitPricePaise: 10_000,
        deltaPaise: 1_000,
      },
    ]);
    expect(reorder.totals.totalPaise).toBe(10_000);
    expect(getReorderCartItemsCount()).toBe(1);
  });
});
