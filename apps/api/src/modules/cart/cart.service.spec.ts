import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { UpsertCartSchema } from '@paramkirana/shared';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma.service';
import { computeCartTotals, resolveCartLineUnitPricePaise } from './cart-pricing.util';
import { CartService } from './cart.service';

interface MockCartProduct {
  id: string;
  storeId: string;
  customNameEn: string | null;
  customNameKn: string | null;
  customImageUrl: string | null;
  pricePaise: number;
  mrpPaise: number;
  unitType: 'PACKED' | 'LOOSE_WEIGHT';
  weightStepsGrams: number[];
  inStock: boolean;
  reviewStatus: 'APPROVED' | 'PENDING_REVIEW';
  masterProduct: {
    nameEn: string;
    nameKn: string;
    imageUrl: string | null;
    packSizeLabel: string;
    netQuantityLabel: string;
    status: 'ACTIVE' | 'BLOCKED';
    isRestricted: boolean;
  } | null;
  category: { isRestricted: boolean };
}

function createCartHarness(options: {
  storeAId: string;
  storeBId: string;
  products: MockCartProduct[];
}) {
  const savedCarts: Array<{ storeId: string; userId: string | null; itemCount: number }> = [];
  const withStoreCalls: string[] = [];

  const stores = [
    {
      id: options.storeAId,
      slug: 'ravi-stores',
      status: 'LIVE',
      supportsPickup: true,
      supportsDelivery: true,
      minOrderPaise: 15_000,
      deliveryFeePaise: 2_500,
      freeDeliveryAbovePaise: 50_000,
    },
    {
      id: options.storeBId,
      slug: 'sri-lakshmi',
      status: 'LIVE',
      supportsPickup: true,
      supportsDelivery: true,
      minOrderPaise: 10_000,
      deliveryFeePaise: 2_000,
      freeDeliveryAbovePaise: 40_000,
    },
  ];

  const prisma = {
    withSystem: vi.fn(async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        store: {
          findUnique: vi.fn(async (args: { where: { slug: string } }) =>
            stores.find((s) => s.slug === args.where.slug) ?? null,
          ),
        },
      };
      return fn(tx);
    }),
    withStore: vi.fn(async <T>(storeId: string, fn: (tx: unknown) => Promise<T>) => {
      withStoreCalls.push(storeId);
      const tx = {
        storeProduct: {
          findMany: vi.fn(async (args: { where: { storeId: string; id: { in: string[] } } }) => {
            const allow = new Set(args.where.id.in);
            // Simulates RLS: only products belonging to active storeId are visible.
            return options.products.filter((p) => p.storeId === storeId && allow.has(p.id));
          }),
        },
        cart: {
          findFirst: vi.fn(async () => null),
          create: vi.fn(async () => ({ id: randomUUID() })),
          update: vi.fn(async () => ({})),
        },
        cartItem: {
          deleteMany: vi.fn(async () => ({ count: 0 })),
          createMany: vi.fn(async (args: { data: unknown[] }) => {
            savedCarts.push({ storeId, userId: null, itemCount: args.data.length });
            return { count: args.data.length };
          }),
        },
      };
      return fn(tx);
    }),
  } as unknown as PrismaService;

  return { service: new CartService(prisma), savedCarts, withStoreCalls };
}

describe('cart-pricing.util & CartService', () => {
  it('validates loose-item weight steps and computes delivery fees, free-delivery threshold, and PICKUP = 0', () => {
    const looseHalfKg = resolveCartLineUnitPricePaise({
      storeProductId: randomUUID(),
      pricePaise: 18_000,
      unitType: 'LOOSE_WEIGHT',
      weightStepsGrams: [250, 500, 1000],
      selectedWeightGrams: 500,
    });
    expect(looseHalfKg).toEqual({ unitPricePaise: 9_000, weightGrams: 500 });

    expect(() =>
      resolveCartLineUnitPricePaise({
        storeProductId: randomUUID(),
        pricePaise: 18_000,
        unitType: 'LOOSE_WEIGHT',
        weightStepsGrams: [250, 500, 1000],
        selectedWeightGrams: 750,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      resolveCartLineUnitPricePaise({
        storeProductId: randomUUID(),
        pricePaise: 6_000,
        unitType: 'PACKED',
        weightStepsGrams: [],
        selectedWeightGrams: 500,
      }),
    ).toThrow(BadRequestException);

    const rules = {
      minOrderPaise: 15_000,
      deliveryFeePaise: 2_500,
      freeDeliveryAbovePaise: 50_000,
    };

    // PICKUP always has 0 delivery fee and meets min order.
    const pickupTotals = computeCartTotals([9_000], rules, 'PICKUP');
    expect(pickupTotals.deliveryFeePaise).toBe(0);
    expect(pickupTotals.totalPaise).toBe(9_000);
    expect(pickupTotals.meetsMinOrder).toBe(true);

    // DELIVERY below min order and below free threshold.
    const smallDelivery = computeCartTotals([10_000], rules, 'DELIVERY');
    expect(smallDelivery.deliveryFeePaise).toBe(2_500);
    expect(smallDelivery.totalPaise).toBe(12_500);
    expect(smallDelivery.meetsMinOrder).toBe(false);
    expect(smallDelivery.shortfallForMinOrderPaise).toBe(5_000);
    expect(smallDelivery.amountForFreeDeliveryPaise).toBe(40_000);

    // DELIVERY meeting free-delivery threshold waives delivery fee.
    const freeDelivery = computeCartTotals([50_000], rules, 'DELIVERY');
    expect(freeDelivery.deliveryFeePaise).toBe(0);
    expect(freeDelivery.totalPaise).toBe(50_000);
    expect(freeDelivery.meetsMinOrder).toBe(true);
    expect(freeDelivery.amountForFreeDeliveryPaise).toBe(0);
  });

  it('validates cart inside withStore(store.id), rejects Store B products, and rejects out-of-stock items', async () => {
    const storeAId = randomUUID();
    const storeBId = randomUUID();
    const dalA: MockCartProduct = {
      id: randomUUID(),
      storeId: storeAId,
      customNameEn: null,
      customNameKn: null,
      customImageUrl: null,
      pricePaise: 18_000,
      mrpPaise: 19_000,
      unitType: 'LOOSE_WEIGHT',
      weightStepsGrams: [250, 500, 1000],
      inStock: true,
      reviewStatus: 'APPROVED',
      masterProduct: {
        nameEn: 'Toor Dal',
        nameKn: 'ತೊಗರಿ ಬೇಳೆ',
        imageUrl: null,
        packSizeLabel: '1 kg',
        netQuantityLabel: '1 kg',
        status: 'ACTIVE',
        isRestricted: false,
      },
      category: { isRestricted: false },
    };
    const outOfStockA: MockCartProduct = {
      ...dalA,
      id: randomUUID(),
      unitType: 'PACKED',
      weightStepsGrams: [],
      inStock: false,
    };
    const itemFromStoreB: MockCartProduct = {
      ...dalA,
      id: randomUUID(),
      storeId: storeBId,
      unitType: 'PACKED',
      weightStepsGrams: [],
    };

    const { service, withStoreCalls, savedCarts } = createCartHarness({
      storeAId,
      storeBId,
      products: [dalA, outOfStockA, itemFromStoreB],
    });

    // Valid cart with loose-weight 500 g x 2 = ₹180 -> meets ₹150 min order, delivery fee ₹25 = ₹205.
    const valid = await service.validateAndUpsertCart(
      'ravi-stores',
      UpsertCartSchema.parse({
        fulfillmentType: 'DELIVERY',
        items: [{ storeProductId: dalA.id, quantity: 2, selectedWeightGrams: 500 }],
      }),
      { userId: randomUUID() },
    );
    expect(valid.subtotalPaise).toBe(18_000);
    expect(valid.deliveryFeePaise).toBe(2_500);
    expect(valid.totalPaise).toBe(20_500);
    expect(valid.meetsMinOrder).toBe(true);
    expect(withStoreCalls).toEqual([storeAId]);
    expect(savedCarts).toHaveLength(1);

    // Cross-store cart rejection: Store A's cart cannot accept Store B's storeProductId.
    await expect(
      service.validateAndUpsertCart(
        'ravi-stores',
        UpsertCartSchema.parse({
          fulfillmentType: 'PICKUP',
          items: [{ storeProductId: itemFromStoreB.id, quantity: 1 }],
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    // Out-of-stock rejection.
    await expect(
      service.validateAndUpsertCart(
        'ravi-stores',
        UpsertCartSchema.parse({
          fulfillmentType: 'PICKUP',
          items: [{ storeProductId: outOfStockA.id, quantity: 1 }],
        }),
      ),
    ).rejects.toThrow(ConflictException);
  });
});
