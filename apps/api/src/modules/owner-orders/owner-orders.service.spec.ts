import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  AcceptOrderSchema,
  DeliveryHelperDeliverSchema,
  EditOrderItemsSchema,
  MarkPaymentReceivedSchema,
  OwnerDailySummaryQuerySchema,
  OwnerOrdersQuerySchema,
  RejectOrderSchema,
  TransitionOrderStatusSchema,
} from '@paramkirana/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type FcmProvider } from '../../adapters/interfaces';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { PrismaService } from '../../common/prisma.service';
import { DOMAIN_EVENTS } from '../../events/domain-events';
import { createSignedDeliveryToken } from './delivery-token.util';
import { OwnerOrdersService } from './owner-orders.service';

function createMockFcmProvider(): FcmProvider & {
  sendHighPriorityData: ReturnType<typeof vi.fn>;
} {
  return {
    sendHighPriorityData: vi.fn().mockResolvedValue({
      providerMessageId: 'fcm-mock-1',
      delivered: true,
    }),
  };
}

describe('B-03 OwnerOrdersService (unit)', () => {
  const previousDeliverySecret = process.env['DELIVERY_LINK_SECRET'];

  beforeAll(() => {
    process.env['DELIVERY_LINK_SECRET'] = 'unit-test-delivery-link-secret-at-least-32-chars';
  });

  afterAll(() => {
    if (previousDeliverySecret === undefined) {
      delete process.env['DELIVERY_LINK_SECRET'];
    } else {
      process.env['DELIVERY_LINK_SECRET'] = previousDeliverySecret;
    }
  });

  const storeId = randomUUID();
  const ownerUserId = randomUUID();
  const ownerUser: AccessTokenPayload = {
    sub: ownerUserId,
    role: 'OWNER',
    storeId,
    deviceId: 'dev-owner-1',
  };

  it('handles concurrent acceptOrder race so exactly 1 succeeds and 1 fails with 409 ORDER_ALREADY_HANDLED', async () => {
    const orderId = randomUUID();
    let currentStatus: 'PLACED' | 'ACCEPTED' = 'PLACED';
    const orderRecord = {
      id: orderId,
      orderNumber: 'PK-20261210-0001',
      storeId,
      originStoreId: null,
      parentOrderId: null,
      routingMode: 'DIRECT' as const,
      customerUserId: randomUUID(),
      status: currentStatus,
      fulfillmentType: 'DELIVERY' as const,
      paymentMethod: 'CASH' as const,
      paymentStatus: 'PENDING' as const,
      subtotalPaise: 15_000,
      deliveryFeePaise: 2_000,
      totalPaise: 17_000,
      addressSnapshotJson: null,
      pickupCode: null,
      estimatedReadyMinutes: null as number | null,
      customerNote: null,
      deliveryHelperTokenHash: null as string | null,
      deliveryLinkExpiresAt: null as Date | null,
      placedAt: new Date(),
      acceptedAt: null as Date | null,
      completedAt: null as Date | null,
    };

    const orderEventCreate = vi.fn().mockResolvedValue({ id: randomUUID() });
    const messageLogCreate = vi.fn().mockResolvedValue({ id: randomUUID() });

    const mockTx = {
      order: {
        updateMany: vi.fn().mockImplementation(async ({ where, data }) => {
          // Simulate PostgreSQL row-level atomic conditional WHERE status = 'PLACED'
          if (where.id === orderId && where.storeId === storeId && currentStatus === where.status) {
            currentStatus = data.status;
            orderRecord.status = data.status;
            orderRecord.acceptedAt = data.acceptedAt;
            orderRecord.estimatedReadyMinutes = data.estimatedReadyMinutes;
            return { count: 1 };
          }
          return { count: 0 };
        }),
        findFirst: vi.fn().mockImplementation(async () => ({ ...orderRecord })),
      },
      orderEvent: { create: orderEventCreate },
      messageLog: { create: messageLogCreate },
      store: {
        findUnique: vi.fn().mockResolvedValue({ ownerUserId, phone: '+919876543210' }),
      },
      refreshSession: {
        findMany: vi.fn().mockResolvedValue([{ fcmToken: 'fcm-token-device-1' }]),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const eventEmitter = new EventEmitter2();
    const emitSpy = vi.spyOn(eventEmitter, 'emit');
    const fcmProvider = createMockFcmProvider();
    const service = new OwnerOrdersService(mockPrisma, eventEmitter, fcmProvider);

    const payload = AcceptOrderSchema.parse({ estimatedReadyMinutes: 25 });
    const [res1, res2] = await Promise.allSettled([
      service.acceptOrder(ownerUser, orderId, payload),
      service.acceptOrder(ownerUser, orderId, payload),
    ]);

    const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
    const rejected = [res1, res2].filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    if (fulfilled[0]?.status === 'fulfilled') {
      expect(fulfilled[0].value.order.status).toBe('ACCEPTED');
      expect(fulfilled[0].value.order.estimatedReadyMinutes).toBe(25);
    }
    if (rejected[0]?.status === 'rejected') {
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);
      expect((rejected[0].reason as ConflictException).getResponse()).toMatchObject({
        code: 'ORDER_ALREADY_HANDLED',
      });
    }

    expect(orderEventCreate).toHaveBeenCalledTimes(1);
    expect(fcmProvider.sendHighPriorityData).toHaveBeenCalledWith({
      tokens: ['fcm-token-device-1'],
      data: expect.objectContaining({ type: 'CANCEL_ALARM', orderId, reason: 'ACCEPTED' }),
    });
    expect(emitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL,
      expect.objectContaining({ orderId, storeId, reason: 'ACCEPTED' }),
    );
    expect(emitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_STATUS_CHANGED,
      expect.objectContaining({
        orderId,
        storeId,
        previousStatus: 'PLACED',
        status: 'ACCEPTED',
      }),
    );
  });

  it('rejects PLACED order with reason and cancels escalation/alarm', async () => {
    const orderId = randomUUID();
    let status: 'PLACED' | 'REJECTED' = 'PLACED';
    const orderEventCreate = vi.fn().mockResolvedValue({ id: randomUUID() });

    const mockTx = {
      order: {
        updateMany: vi.fn().mockImplementation(async ({ where }) => {
          if (status === where.status) {
            status = 'REJECTED';
            return { count: 1 };
          }
          return { count: 0 };
        }),
        findFirst: vi.fn().mockImplementation(async () => ({
          id: orderId,
          orderNumber: 'PK-20261210-0002',
          storeId,
          status,
          totalPaise: 9_500,
          deliveryHelperTokenHash: null,
        })),
      },
      orderEvent: { create: orderEventCreate },
      store: { findUnique: vi.fn().mockResolvedValue(null) },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const eventEmitter = new EventEmitter2();
    const emitSpy = vi.spyOn(eventEmitter, 'emit');
    const service = new OwnerOrdersService(mockPrisma, eventEmitter, createMockFcmProvider());

    const result = await service.rejectOrder(
      ownerUser,
      orderId,
      RejectOrderSchema.parse({ reason: 'Shop closing soon' }),
    );
    expect(result.order.status).toBe('REJECTED');
    expect(orderEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fromStatus: 'PLACED',
          toStatus: 'REJECTED',
          reason: 'Shop closing soon',
        }),
      }),
    );
    expect(emitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL,
      expect.objectContaining({ orderId, reason: 'REJECTED' }),
    );

    // Second reject fails with 409 ORDER_ALREADY_HANDLED
    await expect(
      service.rejectOrder(ownerUser, orderId, RejectOrderSchema.parse({ reason: 'Duplicate' })),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('edits items ONLY while ACCEPTED, recalculates delivery fee & totals, and emits OrderItemsUpdatedEvent', async () => {
    const orderId = randomUUID();
    const itemAId = randomUUID();
    const itemBId = randomUUID();

    let orderState = {
      id: orderId,
      orderNumber: 'PK-20261210-0003',
      storeId,
      status: 'ACCEPTED' as 'PLACED' | 'ACCEPTED' | 'READY',
      fulfillmentType: 'DELIVERY' as const,
      subtotalPaise: 52_000,
      deliveryFeePaise: 0,
      totalPaise: 52_000,
      deliveryHelperTokenHash: null,
      store: {
        deliveryFeePaise: 2_500,
        freeDeliveryAbovePaise: 50_000,
      },
      items: [
        {
          id: itemAId,
          orderId,
          storeId,
          storeProductId: randomUUID(),
          nameSnapshotEn: 'Aashirvaad Atta 5kg',
          nameSnapshotKn: null,
          unitPricePaise: 28_000,
          quantity: 1,
          weightGrams: null,
          lineTotalPaise: 28_000,
          status: 'ACTIVE' as const,
        },
        {
          id: itemBId,
          orderId,
          storeId,
          storeProductId: randomUUID(),
          nameSnapshotEn: 'Tata Salt 1kg',
          nameSnapshotKn: null,
          unitPricePaise: 8_000,
          quantity: 3,
          weightGrams: null,
          lineTotalPaise: 24_000,
          status: 'ACTIVE' as const,
        },
      ],
    };

    const orderItemUpdate = vi.fn().mockResolvedValue({});
    const orderEventCreate = vi.fn().mockResolvedValue({ id: randomUUID() });
    const callOrder: string[] = [];
    const queryRaw = vi.fn().mockImplementation(async () => {
      callOrder.push('lock');
      return [{ id: orderId }];
    });

    const mockTx = {
      $queryRaw: queryRaw,
      order: {
        findFirst: vi.fn().mockImplementation(async () => {
          callOrder.push('findFirst');
          return orderState;
        }),
        updateMany: vi.fn().mockImplementation(async ({ data }) => {
          orderState = { ...orderState, ...data };
          return { count: 1 };
        }),
      },
      orderItem: { update: orderItemUpdate },
      orderEvent: { create: orderEventCreate },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const eventEmitter = new EventEmitter2();
    const emitSpy = vi.spyOn(eventEmitter, 'emit');
    const service = new OwnerOrdersService(mockPrisma, eventEmitter, createMockFcmProvider());

    // Remove item A (28000) and reduce item B from qty 3 -> 2 (16000)
    // New subtotal = 16000 (< 50000 threshold) => deliveryFee = 2500 => total = 18500
    const res = await service.editOrderItems(
      ownerUser,
      orderId,
      EditOrderItemsSchema.parse({
        updates: [
          { orderItemId: itemAId, status: 'UNAVAILABLE_REMOVED' },
          { orderItemId: itemBId, status: 'QUANTITY_ADJUSTED', quantity: 2 },
        ],
      }),
    );

    expect(callOrder[0]).toBe('lock');
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(res.order.subtotalPaise).toBe(16_000);
    expect(res.order.deliveryFeePaise).toBe(2_500);
    expect(res.order.totalPaise).toBe(18_500);
    expect(res.removedItems).toHaveLength(1);
    expect(res.adjustedItems).toHaveLength(1);
    expect(orderItemUpdate).toHaveBeenCalledTimes(2);
    expect(orderEventCreate).toHaveBeenCalledTimes(1);
    expect(emitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_ITEMS_UPDATED,
      expect.objectContaining({
        orderId,
        storeId,
        newTotalPaise: 18_500,
      }),
    );

    // Reject removing all items
    await expect(
      service.editOrderItems(
        ownerUser,
        orderId,
        EditOrderItemsSchema.parse({
          updates: [
            { orderItemId: itemAId, status: 'UNAVAILABLE_REMOVED' },
            { orderItemId: itemBId, status: 'UNAVAILABLE_REMOVED' },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Reject increasing quantity above ordered quantity
    await expect(
      service.editOrderItems(
        ownerUser,
        orderId,
        EditOrderItemsSchema.parse({
          updates: [{ orderItemId: itemBId, status: 'QUANTITY_ADJUSTED', quantity: 5 }],
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Reject edits once order moves to READY
    orderState = { ...orderState, status: 'READY' };
    await expect(
      service.editOrderItems(
        ownerUser,
        orderId,
        EditOrderItemsSchema.parse({
          updates: [{ orderItemId: itemBId, status: 'QUANTITY_ADJUSTED', quantity: 1 }],
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('enforces state machine transitions, issues 24h signed delivery link on OUT_FOR_DELIVERY, and enforces expiry & single-use invalidation', async () => {
    const orderId = randomUUID();
    let orderState = {
      id: orderId,
      orderNumber: 'PK-20261210-0004',
      storeId,
      status: 'READY' as 'READY' | 'OUT_FOR_DELIVERY' | 'DELIVERED',
      fulfillmentType: 'DELIVERY' as 'DELIVERY' | 'PICKUP',
      paymentMethod: 'CASH' as const,
      paymentStatus: 'PENDING' as 'PENDING' | 'RECEIVED',
      subtotalPaise: 12_000,
      deliveryFeePaise: 1_500,
      totalPaise: 13_500,
      addressSnapshotJson: { addressLine: '12 Main Rd', landmark: 'Near Temple', pincode: '560003' },
      customerNote: 'Ring bell',
      deliveryHelperTokenHash: null as string | null,
      deliveryLinkExpiresAt: null as Date | null,
      completedAt: null as Date | null,
      store: { name: 'Ravi Kirana', phone: '+919876543210' },
      customer: { name: 'Asha', phone: '+919988776655' },
      items: [
        {
          id: randomUUID(),
          nameSnapshotEn: 'Nandini Milk 500ml',
          nameSnapshotKn: 'ನಂದಿನಿ ಹಾಲು',
          quantity: 2,
          weightGrams: null,
          lineTotalPaise: 4_800,
          status: 'ACTIVE' as const,
        },
      ],
    };

    const mockTx = {
      order: {
        findFirst: vi.fn().mockImplementation(async ({ where }) => {
          if (where?.deliveryHelperTokenHash) {
            return orderState.deliveryHelperTokenHash === where.deliveryHelperTokenHash
              ? { ...orderState }
              : null;
          }
          return { ...orderState };
        }),
        updateMany: vi.fn().mockImplementation(async ({ where, data }) => {
          if (where.status && where.status !== orderState.status) {
            return { count: 0 };
          }
          if (
            where.deliveryHelperTokenHash &&
            where.deliveryHelperTokenHash !== orderState.deliveryHelperTokenHash
          ) {
            return { count: 0 };
          }
          orderState = { ...orderState, ...data };
          return { count: 1 };
        }),
      },
      orderEvent: { create: vi.fn().mockResolvedValue({ id: randomUUID() }) },
      paymentRecord: { create: vi.fn().mockResolvedValue({ id: randomUUID() }) },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const eventEmitter = new EventEmitter2();
    const service = new OwnerOrdersService(mockPrisma, eventEmitter, createMockFcmProvider());

    // Invalid transition: DELIVERY cannot jump READY -> DELIVERED directly
    await expect(
      service.transitionOrderStatus(
        ownerUser,
        orderId,
        TransitionOrderStatusSchema.parse({ toStatus: 'DELIVERED' }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Valid transition: READY -> OUT_FOR_DELIVERY generates signed 24h link
    const outRes = await service.transitionOrderStatus(
      ownerUser,
      orderId,
      TransitionOrderStatusSchema.parse({ toStatus: 'OUT_FOR_DELIVERY' }),
    );
    expect(outRes.order.status).toBe('OUT_FOR_DELIVERY');
    expect(outRes.deliveryLink).toBeDefined();
    expect(outRes.deliveryLink?.path).toMatch(/^\/d\//);

    const token = outRes.deliveryLink!.token;

    // Public delivery helper read succeeds with masked phones and amount to collect
    const helperView = await service.getDeliveryLinkDetails(token);
    expect(helperView.orderNumber).toBe('PK-20261210-0004');
    expect(helperView.customerPhoneMasked).toBe('99XXXX6655');
    expect(helperView.amountToCollectPaise).toBe(13_500);

    // Expired token (>24h ago) returns 410 DELIVERY_LINK_EXPIRED
    const expiredDate = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const expiredLink = createSignedDeliveryToken(orderId, expiredDate);
    const savedHash = orderState.deliveryHelperTokenHash;
    const savedExpires = orderState.deliveryLinkExpiresAt;
    orderState.deliveryHelperTokenHash = expiredLink.tokenHash;
    orderState.deliveryLinkExpiresAt = expiredLink.expiresAt;

    let expiredErr: unknown;
    try {
      await service.getDeliveryLinkDetails(expiredLink.token);
    } catch (err) {
      expiredErr = err;
    }
    expect(expiredErr).toBeInstanceOf(GoneException);
    expect((expiredErr as GoneException).getResponse()).toMatchObject({
      code: 'DELIVERY_LINK_EXPIRED',
    });

    // Restore valid token and mark delivered with paymentReceived: true
    orderState.deliveryHelperTokenHash = savedHash;
    orderState.deliveryLinkExpiresAt = savedExpires;

    const delivered = await service.completeDeliveryByHelper(
      token,
      DeliveryHelperDeliverSchema.parse({ paymentReceived: true }),
    );
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.paymentStatus).toBe('RECEIVED');
    expect(orderState.deliveryHelperTokenHash).toBeNull();

    // Single-use invalidation: reusing the same token fails
    await expect(service.getDeliveryLinkDetails(token)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.completeDeliveryByHelper(token, DeliveryHelperDeliverSchema.parse({})),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Terminal state transition rejected
    await expect(
      service.transitionOrderStatus(
        ownerUser,
        orderId,
        TransitionOrderStatusSchema.parse({ toStatus: 'READY' }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('confirms payment idempotently and aggregates daily IST summary metrics', async () => {
    const orderId = randomUUID();
    let paymentStatus: 'PENDING' | 'RECEIVED' = 'PENDING';
    const paymentRecordCreate = vi.fn().mockResolvedValue({ id: randomUUID() });
    const auditLogCreate = vi.fn().mockResolvedValue({ id: randomUUID() });

    const mockTx = {
      order: {
        findFirst: vi.fn().mockImplementation(async () => ({
          id: orderId,
          storeId,
          status: 'DELIVERED',
          paymentMethod: 'UPI_DIRECT',
          paymentStatus,
          totalPaise: 24_000,
          deliveryHelperTokenHash: null,
        })),
        updateMany: vi.fn().mockImplementation(async () => {
          if (paymentStatus === 'PENDING') {
            paymentStatus = 'RECEIVED';
            return { count: 1 };
          }
          return { count: 0 };
        }),
        findMany: vi.fn().mockResolvedValue([
          { status: 'PLACED', totalPaise: 10_000, paymentStatus: 'PENDING' },
          { status: 'ACCEPTED', totalPaise: 15_000, paymentStatus: 'PENDING' },
          { status: 'DELIVERED', totalPaise: 24_000, paymentStatus: 'RECEIVED' },
          { status: 'REJECTED', totalPaise: 8_000, paymentStatus: 'PENDING' },
          { status: 'DECLINED_TIMEOUT', totalPaise: 5_000, paymentStatus: 'PENDING' },
        ]),
      },
      paymentRecord: { create: paymentRecordCreate },
      auditLog: { create: auditLogCreate },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerOrdersService(
      mockPrisma,
      new EventEmitter2(),
      createMockFcmProvider(),
    );

    const first = await service.markPaymentReceived(
      ownerUser,
      orderId,
      MarkPaymentReceivedSchema.parse({ method: 'UPI_DIRECT' }),
    );
    expect(first.alreadyConfirmed).toBe(false);
    expect(first.order.paymentStatus).toBe('RECEIVED');
    expect(paymentRecordCreate).toHaveBeenCalledTimes(1);
    expect(auditLogCreate).toHaveBeenCalledTimes(1);

    // Repeat call is idempotent (no duplicate PaymentRecord)
    const second = await service.markPaymentReceived(
      ownerUser,
      orderId,
      MarkPaymentReceivedSchema.parse({}),
    );
    expect(second.alreadyConfirmed).toBe(true);
    expect(paymentRecordCreate).toHaveBeenCalledTimes(1);

    // Daily summary aggregates properly (excludes unaccepted PLACED, rejected, and timed-out from sales/pending payments)
    const summary = await service.getDailySummary(
      ownerUser,
      OwnerDailySummaryQuerySchema.parse({ date: '2026-12-10' }),
    );
    expect(summary).toEqual({
      dateIst: '2026-12-10',
      totalOrders: 5,
      placedOrders: 1,
      acceptedOrders: 1,
      readyOrders: 0,
      outForDeliveryOrders: 0,
      deliveredOrders: 1,
      rejectedOrders: 1,
      declinedTimeoutOrders: 1,
      cancelledOrders: 0,
      grossSalesPaise: 39_000,
      deliveredSalesPaise: 24_000,
      confirmedPaymentsPaise: 24_000,
      pendingPaymentsCount: 1,
      pendingPaymentsPaise: 15_000,
    });
  });
});

// Live PostgreSQL concurrency race + delivery link + cross-store RLS isolation test (runs in CI)
const hasDb = Boolean(process.env['DATABASE_URL']);
if (process.env['CI'] === 'true' && !hasDb) {
  throw new Error('DATABASE_URL must be set in CI to run B-03 live RLS isolation tests.');
}

describe.skipIf(!hasDb)('B-03 OwnerOrdersService (live Postgres, concurrency & RLS)', () => {
  const prisma = new PrismaService();
  const eventEmitter = new EventEmitter2();
  const fcmProvider = createMockFcmProvider();
  const service = new OwnerOrdersService(prisma, eventEmitter, fcmProvider);

  const suffix = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdStoreIds: string[] = [];
  const createdCategoryIds: string[] = [];

  afterAll(async () => {
    await prisma.withSystem(async (tx) => {
      if (createdStoreIds.length > 0) {
        await tx.orderEvent.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.orderItem.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.paymentRecord.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.messageLog.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.order.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.storeProduct.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.auditLog.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.store.deleteMany({ where: { id: { in: createdStoreIds } } });
      }
      if (createdCategoryIds.length > 0) {
        await tx.masterCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
      }
      if (createdUserIds.length > 0) {
        await tx.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    });
    await prisma.client.$disconnect();
  });

  it('passes real DB accept race, full delivery lifecycle, single-use helper link, and cross-store RLS isolation', async () => {
    const setup = await prisma.withSystem(async (tx) => {
      const ownerA = await tx.user.create({
        data: { phone: `+919830${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const ownerB = await tx.user.create({
        data: { phone: `+919831${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const customer = await tx.user.create({
        data: {
          phone: `+919832${suffix.slice(0, 6)}`,
          name: 'Meena Devi',
          role: 'CUSTOMER',
          isAgeVerified18: true,
        },
      });
      createdUserIds.push(ownerA.id, ownerB.id, customer.id);

      const storeA = await tx.store.create({
        data: {
          slug: `ord-rls-a-${suffix}`,
          name: `Order Store A ${suffix}`,
          ownerUserId: ownerA.id,
          phone: ownerA.phone,
          addressLine: '1st Cross, Malleshwaram',
          city: 'Bengaluru',
          pincode: '560003',
          deliveryPincodes: ['560003'],
          deliveryFeePaise: 2_000,
          freeDeliveryAbovePaise: 30_000,
          status: 'LIVE',
        },
      });
      const storeB = await tx.store.create({
        data: {
          slug: `ord-rls-b-${suffix}`,
          name: `Order Store B ${suffix}`,
          ownerUserId: ownerB.id,
          phone: ownerB.phone,
          addressLine: '2nd Cross, Indiranagar',
          city: 'Bengaluru',
          pincode: '560038',
          deliveryPincodes: ['560038'],
          status: 'LIVE',
        },
      });
      createdStoreIds.push(storeA.id, storeB.id);

      const category = await tx.masterCategory.create({
        data: { slug: `ord-cat-${suffix}`, nameEn: 'Staples', nameKn: 'ದಿನಸಿ' },
      });
      createdCategoryIds.push(category.id);

      const spA1 = await tx.storeProduct.create({
        data: {
          storeId: storeA.id,
          categoryId: category.id,
          customNameEn: 'Sona Masoori Rice 5kg',
          pricePaise: 32_000,
          mrpPaise: 35_000,
        },
      });
      const spA2 = await tx.storeProduct.create({
        data: {
          storeId: storeA.id,
          categoryId: category.id,
          customNameEn: 'Tata Salt 1kg',
          pricePaise: 2_800,
          mrpPaise: 2_800,
        },
      });
      const spB1 = await tx.storeProduct.create({
        data: {
          storeId: storeB.id,
          categoryId: category.id,
          customNameEn: 'Nandini Ghee 500ml',
          pricePaise: 34_000,
          mrpPaise: 35_000,
        },
      });

      const orderA = await tx.order.create({
        data: {
          orderNumber: `PK-A-${suffix}`,
          storeId: storeA.id,
          customerUserId: customer.id,
          status: 'PLACED',
          fulfillmentType: 'DELIVERY',
          paymentMethod: 'CASH',
          subtotalPaise: 37_600,
          deliveryFeePaise: 0,
          totalPaise: 37_600,
          addressSnapshotJson: {
            label: 'Home',
            addressLine: '42 Temple Street',
            landmark: 'Opposite Park',
            pincode: '560003',
          },
          items: {
            create: [
              {
                storeId: storeA.id,
                storeProductId: spA1.id,
                nameSnapshotEn: 'Sona Masoori Rice 5kg',
                unitPricePaise: 32_000,
                quantity: 1,
                lineTotalPaise: 32_000,
              },
              {
                storeId: storeA.id,
                storeProductId: spA2.id,
                nameSnapshotEn: 'Tata Salt 1kg',
                unitPricePaise: 2_800,
                quantity: 2,
                lineTotalPaise: 5_600,
              },
            ],
          },
          events: {
            create: {
              storeId: storeA.id,
              toStatus: 'PLACED',
              actorUserId: customer.id,
              actorType: 'CUSTOMER',
            },
          },
        },
        include: { items: true },
      });

      const orderB = await tx.order.create({
        data: {
          orderNumber: `PK-B-${suffix}`,
          storeId: storeB.id,
          customerUserId: customer.id,
          status: 'PLACED',
          fulfillmentType: 'PICKUP',
          paymentMethod: 'UPI_DIRECT',
          subtotalPaise: 34_000,
          deliveryFeePaise: 0,
          totalPaise: 34_000,
          pickupCode: '9142',
          items: {
            create: {
              storeId: storeB.id,
              storeProductId: spB1.id,
              nameSnapshotEn: 'Nandini Ghee 500ml',
              unitPricePaise: 34_000,
              quantity: 1,
              lineTotalPaise: 34_000,
            },
          },
          events: {
            create: {
              storeId: storeB.id,
              toStatus: 'PLACED',
              actorUserId: customer.id,
              actorType: 'CUSTOMER',
            },
          },
        },
      });

      return { ownerA, ownerB, storeA, storeB, orderA, orderB };
    });

    const jwtA: AccessTokenPayload = {
      sub: setup.ownerA.id,
      role: 'OWNER',
      storeId: setup.storeA.id,
      deviceId: 'rls-ord-a',
    };
    const jwtB: AccessTokenPayload = {
      sub: setup.ownerB.id,
      role: 'OWNER',
      storeId: setup.storeB.id,
      deviceId: 'rls-ord-b',
    };

    // 1. Cross-store RLS isolation: Store A cannot see or mutate Store B's order
    const listA = await service.listOrders(jwtA, OwnerOrdersQuerySchema.parse({}));
    expect(listA.orders).toHaveLength(1);
    expect(listA.orders[0]?.['id']).toBe(setup.orderA.id);

    await expect(service.getOrderDetail(jwtA, setup.orderB.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.acceptOrder(jwtA, setup.orderB.id, AcceptOrderSchema.parse({})),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.rejectOrder(jwtA, setup.orderB.id, RejectOrderSchema.parse({ reason: 'Tamper' })),
    ).rejects.toBeInstanceOf(NotFoundException);

    // 2. Real Postgres concurrency race on acceptOrder: 1 succeeds, 1 gets 409 ORDER_ALREADY_HANDLED
    const [race1, race2] = await Promise.allSettled([
      service.acceptOrder(jwtA, setup.orderA.id, AcceptOrderSchema.parse({ estimatedReadyMinutes: 30 })),
      service.acceptOrder(jwtA, setup.orderA.id, AcceptOrderSchema.parse({ estimatedReadyMinutes: 30 })),
    ]);

    const okCount = [race1, race2].filter((r) => r.status === 'fulfilled').length;
    const conflictResults = [race1, race2].filter((r) => r.status === 'rejected');
    expect(okCount).toBe(1);
    expect(conflictResults).toHaveLength(1);
    if (conflictResults[0]?.status === 'rejected') {
      expect(conflictResults[0].reason).toBeInstanceOf(ConflictException);
    }

    // 3. Edit items while ACCEPTED: remove rice (32000), keep 1 salt (2800) => below 30000 free threshold => +2000 fee = 4800
    const riceItem = setup.orderA.items.find((i) => i.nameSnapshotEn.includes('Rice'))!;
    const saltItem = setup.orderA.items.find((i) => i.nameSnapshotEn.includes('Salt'))!;
    const edited = await service.editOrderItems(
      jwtA,
      setup.orderA.id,
      EditOrderItemsSchema.parse({
        updates: [
          { orderItemId: riceItem.id, status: 'UNAVAILABLE_REMOVED' },
          { orderItemId: saltItem.id, status: 'QUANTITY_ADJUSTED', quantity: 1 },
        ],
      }),
    );
    expect(edited.order.subtotalPaise).toBe(2_800);
    expect(edited.order.deliveryFeePaise).toBe(2_000);
    expect(edited.order.totalPaise).toBe(4_800);

    // 4. READY -> OUT_FOR_DELIVERY -> public Delivery Helper link -> DELIVERED + payment
    await service.transitionOrderStatus(
      jwtA,
      setup.orderA.id,
      TransitionOrderStatusSchema.parse({ toStatus: 'READY' }),
    );
    const dispatched = await service.transitionOrderStatus(
      jwtA,
      setup.orderA.id,
      TransitionOrderStatusSchema.parse({ toStatus: 'OUT_FOR_DELIVERY' }),
    );
    expect(dispatched.deliveryLink?.token).toBeTruthy();

    const helperRead = await service.getDeliveryLinkDetails(dispatched.deliveryLink!.token);
    expect(helperRead.amountToCollectPaise).toBe(4_800);
    expect(helperRead.items).toHaveLength(1); // unavailable rice excluded from helper sheet

    const helperDone = await service.completeDeliveryByHelper(
      dispatched.deliveryLink!.token,
      DeliveryHelperDeliverSchema.parse({ paymentReceived: true }),
    );
    expect(helperDone.status).toBe('DELIVERED');
    expect(helperDone.paymentStatus).toBe('RECEIVED');

    // Token is invalidated after single use
    await expect(service.getDeliveryLinkDetails(dispatched.deliveryLink!.token)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    // 5. Daily summary reflects delivered & confirmed payment; Store B's order still untouched
    const summaryA = await service.getDailySummary(jwtA, OwnerDailySummaryQuerySchema.parse({}));
    expect(summaryA.deliveredOrders).toBe(1);
    expect(summaryA.deliveredSalesPaise).toBe(4_800);
    expect(summaryA.confirmedPaymentsPaise).toBe(4_800);

    const detailB = await service.getOrderDetail(jwtB, setup.orderB.id);
    expect(detailB.order['status']).toBe('PLACED');
  });
});
