import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BulkAddCatalogSchema,
  CreateCustomItemSchema,
  OwnerCatalogItemsQuerySchema,
  UpdateStoreProductSchema,
} from '@paramkirana/shared';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { PrismaService } from '../../common/prisma.service';
import { OwnerCatalogService } from './owner-catalog.service';

describe('B-02 OwnerCatalogService (unit)', () => {
  const storeId = randomUUID();
  const ownerUser: AccessTokenPayload = {
    sub: randomUUID(),
    role: 'OWNER',
    storeId,
    deviceId: 'dev-owner-1',
  };

  it('bulk-adds master products with flat % discount, explicit price override, and idempotent skip', async () => {
    const mpPackedId = randomUUID();
    const mpLooseId = randomUUID();
    const mpExistingId = randomUUID();
    const categoryId = randomUUID();

    const createdPayloads: Array<Record<string, unknown>> = [];
    const createdRows: Array<Record<string, unknown>> = [];
    const mockTx = {
      masterProduct: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: mpPackedId,
            categoryId,
            nameEn: 'Tata Salt 1kg',
            mrpPaise: 2_800,
            unitType: 'PACKED',
            status: 'ACTIVE',
            isRestricted: false,
            synonyms: ['salt'],
            category: { id: categoryId, slug: 'staples', isRestricted: false },
          },
          {
            id: mpLooseId,
            categoryId,
            nameEn: 'Toor Dal Loose',
            mrpPaise: 18_000,
            unitType: 'LOOSE_WEIGHT',
            status: 'ACTIVE',
            isRestricted: false,
            synonyms: ['togari bele'],
            category: { id: categoryId, slug: 'staples', isRestricted: false },
          },
          {
            id: mpExistingId,
            categoryId,
            nameEn: 'Existing Rice',
            mrpPaise: 6_500,
            unitType: 'PACKED',
            status: 'ACTIVE',
            isRestricted: false,
            synonyms: [],
            category: { id: categoryId, slug: 'staples', isRestricted: false },
          },
        ]),
      },
      storeProduct: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ masterProductId: mpExistingId }])
          .mockImplementationOnce(async () => createdRows),
        createMany: vi
          .fn()
          .mockImplementation(
            async ({
              data,
              skipDuplicates,
            }: {
              data: Array<Record<string, unknown>>;
              skipDuplicates?: boolean;
            }) => {
              expect(skipDuplicates).toBe(true);
              for (const row of data) {
                createdPayloads.push(row);
                createdRows.push({ id: randomUUID(), ...row });
              }
              return { count: data.length };
            },
          ),
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: randomUUID() }),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);
    const input = BulkAddCatalogSchema.parse({
      defaultDiscountPercent: 5,
      items: [
        { masterProductId: mpPackedId }, // 5% off 2800 = 2660
        { masterProductId: mpLooseId, pricePaise: 17_500 }, // explicit override
        { masterProductId: mpExistingId }, // already exists -> skipped
      ],
    });

    const result = await service.bulkAddFromMaster(ownerUser, input);

    expect(mockTx.storeProduct.createMany).toHaveBeenCalledTimes(1);
    expect(mockTx.storeProduct.create).not.toHaveBeenCalled();
    expect(result.addedCount).toBe(2);
    expect(result.skippedCount).toBe(1);
    expect(result.warnings).toEqual([]);
    expect(createdPayloads[0]).toMatchObject({
      storeId,
      masterProductId: mpPackedId,
      pricePaise: 2_660,
      mrpPaise: 2_800,
      weightStepsGrams: [],
    });
    expect(createdPayloads[1]).toMatchObject({
      storeId,
      masterProductId: mpLooseId,
      pricePaise: 17_500,
      mrpPaise: 18_000,
      weightStepsGrams: [250, 500, 1000],
    });
    expect(mockTx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('handles concurrent duplicate bulkAddFromMaster gracefully via skipDuplicates without throwing', async () => {
    const mpId = randomUUID();
    const categoryId = randomUUID();
    const mockTx = {
      masterProduct: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: mpId,
            categoryId,
            nameEn: 'Amul Butter 100g',
            mrpPaise: 6_000,
            unitType: 'PACKED',
            status: 'ACTIVE',
            isRestricted: false,
            synonyms: [],
            category: { id: categoryId, slug: 'dairy', isRestricted: false },
          },
        ]),
      },
      storeProduct: {
        findMany: vi.fn().mockResolvedValueOnce([]),
        // Simulate another concurrent request inserting the row first (ON CONFLICT DO NOTHING -> count: 0)
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: {
        create: vi.fn(),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);
    const result = await service.bulkAddFromMaster(
      ownerUser,
      BulkAddCatalogSchema.parse({
        defaultDiscountPercent: 0,
        items: [{ masterProductId: mpId }],
      }),
    );

    expect(mockTx.storeProduct.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(result.addedCount).toBe(0);
    expect(result.skippedCount).toBe(1);
    expect(result.items).toEqual([]);
    expect(mockTx.auditLog.create).not.toHaveBeenCalled();
  });

  it('passes updatedSince delta filter and ascending sort for Drift offline sync', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) =>
        fn({ storeProduct: { findMany } }),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);
    const since = '2026-12-09T10:00:00.000Z';
    const query = OwnerCatalogItemsQuerySchema.parse({
      updatedSince: since,
      inStock: 'true',
      limit: '50',
    });

    const result = await service.listStoreItems(ownerUser, query);

    expect(result.items).toEqual([]);
    expect(result.nextCursor).toBeNull();
    expect(typeof result.serverTime).toBe('string');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          storeId,
          inStock: true,
          updatedAt: { gt: new Date(since) },
        }),
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('updates store item price, returns PRICE_EXCEEDS_MRP warning, and rejects <= 0', async () => {
    const storeProductId = randomUUID();
    const existing = {
      id: storeProductId,
      storeId,
      pricePaise: 17_000,
      mrpPaise: 18_000,
      unitType: 'LOOSE_WEIGHT',
      inStock: true,
      isFeatured: false,
      weightStepsGrams: [250, 500, 1000],
    };

    const mockTx = {
      storeProduct: {
        findFirst: vi.fn().mockResolvedValue(existing),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...existing,
          ...data,
        })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: randomUUID() }),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);

    // Zod schema rejects <= 0
    expect(() => UpdateStoreProductSchema.parse({ pricePaise: 0 })).toThrow();
    expect(() => UpdateStoreProductSchema.parse({ pricePaise: -500 })).toThrow();
    // Service also guards defensively
    await expect(
      service.updateStoreItem(ownerUser, storeProductId, { pricePaise: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Price above MRP succeeds with explicit warning + stock toggle + sorted weight steps
    const input = UpdateStoreProductSchema.parse({
      pricePaise: 19_500,
      inStock: false,
      weightStepsGrams: [1000, 250, 500],
    });
    const res = await service.updateStoreItem(ownerUser, storeProductId, input);

    expect(res.item.pricePaise).toBe(19_500);
    expect(res.item.inStock).toBe(false);
    expect(res.item.weightStepsGrams).toEqual([250, 500, 1000]);
    expect(res.warnings).toEqual(['PRICE_EXCEEDS_MRP']);
  });

  it('hard-blocks restricted custom items (tobacco, alcohol, medicines) with 422 RESTRICTED_ITEM_BLOCKED', async () => {
    const categoryId = randomUUID();
    const mockTx = {
      masterCategory: {
        findUnique: vi.fn().mockResolvedValue({
          id: categoryId,
          slug: 'general-kirana',
          isRestricted: false,
        }),
      },
      storeProduct: {
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);
    const blockedNames = [
      'Gold Flake Cigarettes Pack',
      'Kingfisher Beer 650ml',
      'Dolo 650 Paracetamol Tablet',
    ];

    for (const nameEn of blockedNames) {
      const input = CreateCustomItemSchema.parse({
        nameEn,
        categoryId,
        pricePaise: 10_000,
      });

      let caught: unknown;
      try {
        await service.createCustomItem(ownerUser, input);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(UnprocessableEntityException);
      expect((caught as UnprocessableEntityException).getResponse()).toMatchObject({
        code: 'RESTRICTED_ITEM_BLOCKED',
      });
    }

    expect(mockTx.storeProduct.create).not.toHaveBeenCalled();
  });

  it('creates valid custom items as PENDING_REVIEW with audit log', async () => {
    const categoryId = randomUUID();
    const mockTx = {
      masterCategory: {
        findUnique: vi.fn().mockResolvedValue({
          id: categoryId,
          slug: 'fresh-produce',
          isRestricted: false,
        }),
      },
      storeProduct: {
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: randomUUID(),
          ...data,
        })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: randomUUID() }),
      },
    };

    const mockPrisma = {
      withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const service = new OwnerCatalogService(mockPrisma);
    const input = CreateCustomItemSchema.parse({
      nameEn: 'Fresh Curry Leaves Bunch',
      nameKn: 'ಕರಿಬೇವು',
      categoryId,
      pricePaise: 1_500,
      mrpPaise: 1_500,
      unitType: 'PIECE',
      imageUrl: '/uploads/stores/abc/curry-600.webp',
    });

    const res = await service.createCustomItem(ownerUser, input);
    expect(res.item.reviewStatus).toBe('PENDING_REVIEW');
    expect(res.item.customNameEn).toBe('Fresh Curry Leaves Bunch');
    expect(res.warnings).toEqual([]);
    expect(mockTx.auditLog.create).toHaveBeenCalledTimes(1);
  });
});

// Live PostgreSQL + RLS cross-store isolation test (runs in CI where DATABASE_URL is set)
const hasDb = Boolean(process.env['DATABASE_URL']);
if (process.env['CI'] === 'true' && !hasDb) {
  throw new Error('DATABASE_URL must be set in CI to run B-02 live RLS isolation tests.');
}

describe.skipIf(!hasDb)('B-02 OwnerCatalogService (live Postgres & RLS isolation)', () => {
  const prisma = new PrismaService();
  const service = new OwnerCatalogService(prisma);

  const suffix = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdStoreIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdMasterProductIds: string[] = [];

  afterAll(async () => {
    await prisma.withSystem(async (tx) => {
      if (createdStoreIds.length > 0) {
        await tx.storeProduct.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.auditLog.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.store.deleteMany({ where: { id: { in: createdStoreIds } } });
      }
      if (createdMasterProductIds.length > 0) {
        await tx.masterProduct.deleteMany({ where: { id: { in: createdMasterProductIds } } });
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

  it('enforces cross-store RLS isolation on catalog reads/updates and supports updatedSince delta sync', async () => {
    const setup = await prisma.withSystem(async (tx) => {
      const ownerA = await tx.user.create({
        data: { phone: `+919820${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const ownerB = await tx.user.create({
        data: { phone: `+919821${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      createdUserIds.push(ownerA.id, ownerB.id);

      const storeA = await tx.store.create({
        data: {
          slug: `cat-rls-a-${suffix}`,
          name: `Catalog Store A ${suffix}`,
          ownerUserId: ownerA.id,
          phone: ownerA.phone,
          addressLine: '1st Cross, Malleshwaram',
          city: 'Bengaluru',
          pincode: '560003',
          deliveryPincodes: ['560003'],
          status: 'LIVE',
        },
      });
      const storeB = await tx.store.create({
        data: {
          slug: `cat-rls-b-${suffix}`,
          name: `Catalog Store B ${suffix}`,
          ownerUserId: ownerB.id,
          phone: ownerB.phone,
          addressLine: '2nd Cross, Jayanagar',
          city: 'Bengaluru',
          pincode: '560011',
          deliveryPincodes: ['560011'],
          status: 'LIVE',
        },
      });
      createdStoreIds.push(storeA.id, storeB.id);

      const category = await tx.masterCategory.create({
        data: {
          slug: `staples-test-${suffix}`,
          nameEn: 'Test Staples',
          nameKn: 'ದಿನಸಿ',
        },
      });
      createdCategoryIds.push(category.id);

      const masterProduct = await tx.masterProduct.create({
        data: {
          categoryId: category.id,
          brand: 'ParamTest',
          nameEn: `Toor Dal ${suffix}`,
          nameKn: 'ತೊಗರಿ ಬೇಳೆ',
          synonyms: ['togari bele', 'toor dal'],
          unitType: 'PACKED',
          packSizeLabel: '1 kg',
          mrpPaise: 18_000,
          netQuantityLabel: '1 kg',
          status: 'ACTIVE',
        },
      });
      createdMasterProductIds.push(masterProduct.id);

      return { ownerA, ownerB, storeA, storeB, category, masterProduct };
    });

    const jwtA: AccessTokenPayload = {
      sub: setup.ownerA.id,
      role: 'OWNER',
      storeId: setup.storeA.id,
      deviceId: 'rls-cat-a',
    };
    const jwtB: AccessTokenPayload = {
      sub: setup.ownerB.id,
      role: 'OWNER',
      storeId: setup.storeB.id,
      deviceId: 'rls-cat-b',
    };

    // Both stores bulk-add the same master product at different discounts
    const addedA = await service.bulkAddFromMaster(
      jwtA,
      BulkAddCatalogSchema.parse({
        defaultDiscountPercent: 5,
        items: [{ masterProductId: setup.masterProduct.id }],
      }),
    );
    const addedB = await service.bulkAddFromMaster(
      jwtB,
      BulkAddCatalogSchema.parse({
        defaultDiscountPercent: 10,
        items: [{ masterProductId: setup.masterProduct.id }],
      }),
    );

    expect(addedA.items[0]?.pricePaise).toBe(17_100);
    expect(addedB.items[0]?.pricePaise).toBe(16_200);

    const storeBProductId = addedB.items[0]!.id;

    // Cross-store read isolation: Store A only sees its own item
    const listA = await service.listStoreItems(jwtA, OwnerCatalogItemsQuerySchema.parse({}));
    expect(listA.items.length).toBe(1);
    expect(listA.items[0]?.storeId).toBe(setup.storeA.id);

    // Cross-store write isolation: Store A cannot edit Store B's product
    await expect(
      service.updateStoreItem(jwtA, storeBProductId, { pricePaise: 100 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Verify Store B's price remained completely untouched
    const listB = await service.listStoreItems(jwtB, OwnerCatalogItemsQuerySchema.parse({}));
    expect(listB.items[0]?.pricePaise).toBe(16_200);

    // Delta sync test: after watermark, creating a custom item returns only the new item
    const watermark = listA.serverTime;
    await new Promise((resolve) => setTimeout(resolve, 25));

    const customA = await service.createCustomItem(
      jwtA,
      CreateCustomItemSchema.parse({
        nameEn: `Fresh Coriander ${suffix}`,
        categoryId: setup.category.id,
        pricePaise: 1_000,
        unitType: 'PIECE',
      }),
    );
    expect(customA.item.reviewStatus).toBe('PENDING_REVIEW');

    const deltaA = await service.listStoreItems(
      jwtA,
      OwnerCatalogItemsQuerySchema.parse({ updatedSince: watermark }),
    );
    expect(deltaA.items.length).toBe(1);
    expect(deltaA.items[0]?.id).toBe(customA.item.id);
  });
});
