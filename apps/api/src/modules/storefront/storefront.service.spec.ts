import { randomUUID } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_STORE_HOURS,
  StorefrontCatalogQuerySchema,
  StoresByPincodeQuerySchema,
  type StoreHours,
} from '@paramkirana/shared';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AdSlotService } from '../ad-slots/ad-slots.service';
import { InMemoryFeatureFlagCacheAdapter } from '../feature-flags/feature-flag-cache.adapter';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';
import { StorefrontController } from './storefront.controller';
import { computeStoreOpenNow } from './storefront-hours.util';
import { escapeSqlLikePattern, normalizeSearchTerm } from './storefront-search.util';
import { StorefrontService } from './storefront.service';

interface MockStoreRecord {
  id: string;
  slug: string;
  vertical: 'GROCERY';
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  themePaletteKey: string;
  phone: string;
  whatsappNumber: string | null;
  whatsappOptIn: boolean;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  fssaiNumber: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  status: 'DRAFT' | 'PENDING_VERIFICATION' | 'LIVE' | 'SUSPENDED';
  isOpenNow: boolean;
  hoursJson: unknown;
  supportsPickup: boolean;
  supportsDelivery: boolean;
  deliveryPincodes: string[];
  minOrderPaise: number;
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
  defaultLanguage: string;
}

interface MockCategoryRecord {
  id: string;
  slug: string;
  nameEn: string;
  nameKn: string;
  iconUrl: string | null;
  sortOrder: number;
  isRestricted: boolean;
}

interface MockProductRecord {
  id: string;
  storeId: string;
  masterProductId: string | null;
  customNameEn: string | null;
  customNameKn: string | null;
  customImageUrl: string | null;
  categoryId: string;
  pricePaise: number;
  mrpPaise: number;
  unitType: 'PACKED' | 'LOOSE_WEIGHT';
  weightStepsGrams: number[];
  attributesJson: unknown;
  inStock: boolean;
  isFeatured: boolean;
  reviewStatus: 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED';
  masterProduct: {
    id: string;
    brand: string;
    nameEn: string;
    nameKn: string;
    synonyms: string[];
    packSizeLabel: string;
    netQuantityLabel: string;
    countryOfOrigin: string;
    manufacturer: string | null;
    imageUrl: string | null;
    variantLabel: string | null;
    status: 'ACTIVE' | 'MERGED' | 'BLOCKED';
    isRestricted: boolean;
  } | null;
  category: MockCategoryRecord;
}

function makeMockStore(overrides: Partial<MockStoreRecord>): MockStoreRecord {
  return {
    id: randomUUID(),
    slug: 'ravi-stores',
    vertical: 'GROCERY',
    name: 'Ravi Kirana Stores',
    tagline: 'Fresh neighbourhood groceries',
    logoUrl: '/uploads/ravi-logo.webp',
    bannerUrl: null,
    themePaletteKey: 'emerald',
    phone: '+919876543210',
    whatsappNumber: '+919876543210',
    whatsappOptIn: true,
    addressLine: '12th Main, Malleshwaram',
    landmark: 'Near Ganapathi Temple',
    city: 'Bengaluru',
    pincode: '560003',
    lat: 13.0031,
    lng: 77.5643,
    fssaiNumber: '11223344556677',
    upiId: 'ravistores@upi',
    upiPayeeName: 'Ravi Kirana Stores',
    status: 'LIVE',
    isOpenNow: true,
    hoursJson: DEFAULT_STORE_HOURS,
    supportsPickup: true,
    supportsDelivery: true,
    deliveryPincodes: ['560003', '560055'],
    minOrderPaise: 15_000,
    deliveryFeePaise: 2_000,
    freeDeliveryAbovePaise: 50_000,
    defaultLanguage: 'en',
    ...overrides,
  };
}

function createStorefrontMockHarness(options: {
  stores: MockStoreRecord[];
  categories?: MockCategoryRecord[];
  products?: MockProductRecord[];
  adsEnabled?: boolean;
}) {
  const stores = options.stores;
  const categories = options.categories ?? [];
  const products = options.products ?? [];
  const withStoreCalls: string[] = [];

  const withSystem = vi.fn(async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const tx = {
      store: {
        findUnique: vi.fn(async (args: { where: { slug: string } }) => {
          return stores.find((s) => s.slug === args.where.slug) ?? null;
        }),
        findMany: vi.fn(
          async (args: {
            where: {
              status?: string;
              OR?: Array<{ pincode?: string; deliveryPincodes?: { has: string } }>;
            };
          }) => {
            return stores.filter((s) => {
              if (args.where.status && s.status !== args.where.status) {
                return false;
              }
              if (args.where.OR && args.where.OR.length > 0) {
                return args.where.OR.some((clause) => {
                  if (clause.pincode) {
                    return s.pincode === clause.pincode;
                  }
                  if (clause.deliveryPincodes?.has) {
                    return s.deliveryPincodes.includes(clause.deliveryPincodes.has);
                  }
                  return false;
                });
              }
              return true;
            });
          },
        ),
      },
      featureFlag: {
        findMany: vi.fn(async () => [
          {
            key: 'ads_enabled',
            defaultValue: options.adsEnabled ?? false,
            killSwitch: false,
            overrides: [],
          },
          {
            key: 'ai_assistant_enabled',
            defaultValue: false,
            killSwitch: false,
            overrides: [],
          },
        ]),
      },
      adSlot: {
        findMany: vi.fn(async () => []),
      },
    };
    return fn(tx);
  });

  // Simulates PostgreSQL RLS: inside withStore(storeId), ONLY storeId's rows are visible!
  const withStore = vi.fn(
    async <T>(storeId: string, fn: (tx: unknown) => Promise<T>): Promise<T> => {
      withStoreCalls.push(storeId);
      const visibleProducts = products.filter((p) => p.storeId === storeId);

      const tx = {
        storeProduct: {
          groupBy: vi.fn(async () => {
            const counts = new Map<string, number>();
            for (const p of visibleProducts) {
              if (
                p.inStock &&
                p.reviewStatus === 'APPROVED' &&
                !p.category.isRestricted &&
                (!p.masterProduct ||
                  (p.masterProduct.status === 'ACTIVE' && !p.masterProduct.isRestricted))
              ) {
                counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
              }
            }
            return Array.from(counts.entries()).map(([categoryId, count]) => ({
              categoryId,
              _count: { _all: count },
            }));
          }),
          findMany: vi.fn(
            async (args: {
              where?: {
                id?: { in?: string[] };
                categoryId?: string;
                isFeatured?: boolean;
              };
              take?: number;
              cursor?: { id: string };
              skip?: number;
            }) => {
              let filtered = visibleProducts.filter(
                (p) =>
                  p.inStock &&
                  p.reviewStatus === 'APPROVED' &&
                  !p.category.isRestricted &&
                  (!p.masterProduct ||
                    (p.masterProduct.status === 'ACTIVE' && !p.masterProduct.isRestricted)),
              );
              if (args.where?.id?.in) {
                const allow = new Set(args.where.id.in);
                filtered = filtered.filter((p) => allow.has(p.id));
              }
              if (args.where?.categoryId) {
                filtered = filtered.filter((p) => p.categoryId === args.where?.categoryId);
              }
              if (args.where?.isFeatured !== undefined) {
                filtered = filtered.filter((p) => p.isFeatured === args.where?.isFeatured);
              }
              filtered.sort((a, b) => {
                if (a.isFeatured !== b.isFeatured) {
                  return a.isFeatured ? -1 : 1;
                }
                return a.id.localeCompare(b.id);
              });
              if (args.cursor?.id) {
                const idx = filtered.findIndex((p) => p.id === args.cursor?.id);
                filtered = idx >= 0 ? filtered.slice(idx + (args.skip ?? 0)) : [];
              }
              if (args.take !== undefined) {
                filtered = filtered.slice(0, args.take);
              }
              return filtered;
            },
          ),
        },
        masterCategory: {
          findMany: vi.fn(async (args: { where: { id: { in: string[] } } }) => {
            const allow = new Set(args.where.id.in);
            return categories
              .filter((c) => allow.has(c.id) && !c.isRestricted)
              .sort((a, b) => a.sortOrder - b.sortOrder || a.nameEn.localeCompare(b.nameEn));
          }),
        },
        $queryRaw: vi.fn(async (sqlObj: { values?: unknown[] }) => {
          // Extract normalized search term from Prisma.Sql parameterized values.
          const values = sqlObj.values ?? [];
          const rawLike = values.find(
            (v): v is string => typeof v === 'string' && v.startsWith('%') && v.endsWith('%'),
          );
          const needle = rawLike ? rawLike.slice(1, -1).toLowerCase() : '';

          return visibleProducts
            .filter((p) => {
              if (
                !p.inStock ||
                p.reviewStatus !== 'APPROVED' ||
                p.category.isRestricted ||
                (p.masterProduct &&
                  (p.masterProduct.status !== 'ACTIVE' || p.masterProduct.isRestricted))
              ) {
                return false;
              }
              const nameEn = (p.customNameEn ?? p.masterProduct?.nameEn ?? '').toLowerCase();
              const nameKn = (p.customNameKn ?? p.masterProduct?.nameKn ?? '').toLowerCase();
              const brand = (p.masterProduct?.brand ?? '').toLowerCase();
              const syns = (p.masterProduct?.synonyms ?? []).map((s) => s.toLowerCase());
              return (
                nameEn.includes(needle) ||
                nameKn.includes(needle) ||
                brand.includes(needle) ||
                syns.some((syn) => syn === needle || syn.includes(needle))
              );
            })
            .map((p) => ({ id: p.id }));
        }),
      };

      return fn(tx);
    },
  );

  const prisma = { withSystem, withStore } as unknown as PrismaService;
  const featureFlags = new FeatureFlagService(prisma, new InMemoryFeatureFlagCacheAdapter());
  const adSlots = new AdSlotService(prisma, featureFlags);
  const service = new StorefrontService(prisma, featureFlags, adSlots);
  const controller = new StorefrontController(service);

  return { prisma, service, controller, withSystem, withStore, withStoreCalls };
}

describe('storefront-hours.util & storefront-search.util', () => {
  it('computes isOpenNow accurately in Asia/Kolkata across boundaries, manual toggle, and overnight hours', () => {
    // 2026-12-14 is a Monday.
    // 01:29 UTC = 06:59 IST (just before 07:00 open)
    expect(computeStoreOpenNow(true, DEFAULT_STORE_HOURS, new Date('2026-12-14T01:29:00Z'))).toBe(
      false,
    );
    // 01:30 UTC = 07:00 IST (exact open)
    expect(computeStoreOpenNow(true, DEFAULT_STORE_HOURS, new Date('2026-12-14T01:30:00Z'))).toBe(
      true,
    );
    // 16:29 UTC = 21:59 IST (just before 22:00 close)
    expect(computeStoreOpenNow(true, DEFAULT_STORE_HOURS, new Date('2026-12-14T16:29:00Z'))).toBe(
      true,
    );
    // 16:30 UTC = 22:00 IST (exact close)
    expect(computeStoreOpenNow(true, DEFAULT_STORE_HOURS, new Date('2026-12-14T16:30:00Z'))).toBe(
      false,
    );

    // Manual override closed always returns false even during open hours.
    expect(computeStoreOpenNow(false, DEFAULT_STORE_HOURS, new Date('2026-12-14T06:00:00Z'))).toBe(
      false,
    );

    // Empty hoursJson falls back to manualIsOpenNow.
    expect(computeStoreOpenNow(true, {}, new Date('2026-12-14T20:00:00Z'))).toBe(true);

    // Closed weekday (Sunday closed) -> 2026-12-13 06:00 UTC = 11:30 IST Sunday.
    const sundayClosed: StoreHours = {
      ...DEFAULT_STORE_HOURS,
      sun: { open: false, openTime: '07:00', closeTime: '22:00' },
    };
    expect(computeStoreOpenNow(true, sundayClosed, new Date('2026-12-13T06:00:00Z'))).toBe(false);

    // Overnight schedule (Monday 20:00 -> Tuesday 02:00): Tuesday 01:00 IST = Monday 19:30 UTC.
    const overnightHours: StoreHours = {
      ...DEFAULT_STORE_HOURS,
      mon: { open: true, openTime: '20:00', closeTime: '02:00' },
      tue: { open: false, openTime: '09:00', closeTime: '21:00' },
    };
    expect(computeStoreOpenNow(true, overnightHours, new Date('2026-12-14T19:30:00Z'))).toBe(true);
    // Tuesday 02:01 IST = Monday 20:31 UTC -> closed.
    expect(computeStoreOpenNow(true, overnightHours, new Date('2026-12-14T20:31:00Z'))).toBe(false);
  });

  it('normalizes search terms and escapes SQL LIKE wildcards safely', () => {
    expect(normalizeSearchTerm('  Togari   Bele  ')).toBe('togari bele');
    expect(normalizeSearchTerm('  ತೊಗರಿ   ಬೇಳೆ ')).toBe('ತೊಗರಿ ಬೇಳೆ');
    expect(escapeSqlLikePattern('100%_off\\deal')).toBe('100\\%\\_off\\\\deal');
  });
});

describe('StorefrontService & StorefrontController', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates 6-digit pincode and returns LIVE stores sorted by IST open status then name', async () => {
    const pipe = new ZodValidationPipe(StoresByPincodeQuerySchema);
    expect(() => pipe.transform({ pincode: '5600' })).toThrow(BadRequestException);
    expect(pipe.transform({ pincode: '560003' })).toEqual({ pincode: '560003' });

    const closedStore = makeMockStore({
      slug: 'alpha-closed',
      name: 'Alpha Kirana',
      pincode: '560003',
      isOpenNow: false,
    });
    const openB = makeMockStore({
      slug: 'sri-lakshmi',
      name: 'Sri Lakshmi Stores',
      pincode: '560011',
      deliveryPincodes: ['560003'],
      isOpenNow: true,
    });
    const openA = makeMockStore({
      slug: 'ganesh-mart',
      name: 'Ganesh Mart',
      pincode: '560003',
      isOpenNow: true,
    });
    const suspended = makeMockStore({
      slug: 'suspended-shop',
      name: 'AA Suspended',
      pincode: '560003',
      status: 'SUSPENDED',
    });

    const { service } = createStorefrontMockHarness({
      stores: [closedStore, openB, openA, suspended],
    });

    // 06:00 UTC = 11:30 IST (within 07:00-22:00 open hours)
    const res = await service.findStoresByPincode('560003', new Date('2026-12-14T06:00:00Z'));
    expect(res.pincode).toBe('560003');
    expect(res.stores.map((s) => s.slug)).toEqual(['ganesh-mart', 'sri-lakshmi', 'alpha-closed']);
    expect(res.stores.map((s) => s.isOpenNow)).toEqual([true, true, false]);
  });

  it('returns 404 for DRAFT, PENDING_VERIFICATION, SUSPENDED, or missing stores across profile/catalog/manifest', async () => {
    const draft = makeMockStore({ slug: 'draft-shop', status: 'DRAFT' });
    const pending = makeMockStore({ slug: 'pending-shop', status: 'PENDING_VERIFICATION' });
    const suspended = makeMockStore({ slug: 'suspended-shop', status: 'SUSPENDED' });

    const { controller } = createStorefrontMockHarness({
      stores: [draft, pending, suspended],
    });

    const catalogQuery = StorefrontCatalogQuerySchema.parse({});
    for (const badSlug of ['draft-shop', 'pending-shop', 'suspended-shop', 'does-not-exist']) {
      await expect(controller.getStorefrontProfile(badSlug)).rejects.toThrow(NotFoundException);
      await expect(controller.getStorefrontCatalog(badSlug, catalogQuery)).rejects.toThrow(
        NotFoundException,
      );
      await expect(controller.getStorefrontManifest(badSlug)).rejects.toThrow(NotFoundException);
    }
  });

  it('returns branded storefront profile with IST isOpenNow, flags, empty adSlots, and RLS-scoped category counts', async () => {
    const store = makeMockStore({
      slug: 'ravi-stores',
      themePaletteKey: 'saffron',
      whatsappOptIn: false,
      whatsappNumber: '+919876543210',
    });
    const catStaples: MockCategoryRecord = {
      id: randomUUID(),
      slug: 'staples',
      nameEn: 'Atta, Rice & Dal',
      nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ',
      iconUrl: null,
      sortOrder: 1,
      isRestricted: false,
    };
    const product: MockProductRecord = {
      id: randomUUID(),
      storeId: store.id,
      masterProductId: randomUUID(),
      customNameEn: null,
      customNameKn: null,
      customImageUrl: null,
      categoryId: catStaples.id,
      pricePaise: 17_500,
      mrpPaise: 18_500,
      unitType: 'LOOSE_WEIGHT',
      weightStepsGrams: [250, 500, 1000],
      attributesJson: null,
      inStock: true,
      isFeatured: true,
      reviewStatus: 'APPROVED',
      masterProduct: {
        id: randomUUID(),
        brand: 'Param Select',
        nameEn: 'Toor Dal 1 kg',
        nameKn: 'ತೊಗರಿ ಬೇಳೆ 1 kg',
        synonyms: ['togari bele', 'toor dal'],
        packSizeLabel: '1 kg',
        netQuantityLabel: '1 kg',
        countryOfOrigin: 'India',
        manufacturer: 'Karnataka Pulses Millers',
        imageUrl: '/uploads/toor-dal.webp',
        variantLabel: '1 kg',
        status: 'ACTIVE',
        isRestricted: false,
      },
      category: catStaples,
    };

    const { service, withStoreCalls } = createStorefrontMockHarness({
      stores: [store],
      categories: [catStaples],
      products: [product],
      adsEnabled: false,
    });

    const profile = await service.getStorefrontProfile(
      'ravi-stores',
      new Date('2026-12-14T06:00:00Z'),
    );

    expect(withStoreCalls).toEqual([store.id]);
    expect(profile.theme.key).toBe('saffron');
    expect(profile.theme.primaryHex).toBe('#B45309');
    expect(profile.isOpenNow).toBe(true);
    expect(profile.fssaiNumber).toBe('11223344556677');
    expect(profile.upi).toEqual({ upiId: 'ravistores@upi', upiPayeeName: 'Ravi Kirana Stores' });
    // whatsappOptIn is false, so whatsappNumber is hidden on storefront response.
    expect(profile.contact.whatsappNumber).toBeNull();
    expect(profile.featureFlags['ads_enabled']).toBe(false);
    expect(profile.adSlots).toEqual([]);
    expect(profile.categories).toEqual([
      {
        id: catStaples.id,
        slug: 'staples',
        nameEn: 'Atta, Rice & Dal',
        nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ',
        iconUrl: null,
        sortOrder: 1,
        itemCount: 1,
      },
    ]);
  });

  it('matches English, Kannada, and Kanglish terms to the same item, enforces cross-store isolation, and logs no_results_search without PII', async () => {
    const storeA = makeMockStore({ slug: 'ravi-stores', name: 'Ravi Stores' });
    const storeB = makeMockStore({ slug: 'sri-lakshmi', name: 'Sri Lakshmi Stores' });
    const catStaples: MockCategoryRecord = {
      id: randomUUID(),
      slug: 'staples',
      nameEn: 'Atta, Rice & Dal',
      nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ',
      iconUrl: null,
      sortOrder: 1,
      isRestricted: false,
    };

    const masterDal = {
      id: randomUUID(),
      brand: 'Param Select',
      nameEn: 'Toor Dal 1 kg',
      nameKn: 'ತೊಗರಿ ಬೇಳೆ 1 kg',
      synonyms: ['togari bele', 'toor dal', 'arhar dal'],
      packSizeLabel: '1 kg',
      netQuantityLabel: '1 kg',
      countryOfOrigin: 'India',
      manufacturer: 'Karnataka Pulses Millers',
      imageUrl: '/uploads/toor-dal.webp',
      variantLabel: '1 kg',
      status: 'ACTIVE' as const,
      isRestricted: false,
    };

    const storeADal: MockProductRecord = {
      id: randomUUID(),
      storeId: storeA.id,
      masterProductId: masterDal.id,
      customNameEn: null,
      customNameKn: null,
      customImageUrl: null,
      categoryId: catStaples.id,
      pricePaise: 17_500,
      mrpPaise: 18_500,
      unitType: 'LOOSE_WEIGHT',
      weightStepsGrams: [250, 500, 1000],
      attributesJson: null,
      inStock: true,
      isFeatured: true,
      reviewStatus: 'APPROVED',
      masterProduct: masterDal,
      category: catStaples,
    };

    const storeBDal: MockProductRecord = {
      ...storeADal,
      id: randomUUID(),
      storeId: storeB.id,
      pricePaise: 19_500,
    };

    const storeBExclusive: MockProductRecord = {
      id: randomUUID(),
      storeId: storeB.id,
      masterProductId: null,
      customNameEn: 'Store B Special Honey',
      customNameKn: 'ಜೇನುತುಪ್ಪ',
      customImageUrl: null,
      categoryId: catStaples.id,
      pricePaise: 32_000,
      mrpPaise: 35_000,
      unitType: 'PACKED',
      weightStepsGrams: [],
      attributesJson: null,
      inStock: true,
      isFeatured: false,
      reviewStatus: 'APPROVED',
      masterProduct: null,
      category: catStaples,
    };

    const loggerSpy = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined as never);

    const { controller, withStoreCalls } = createStorefrontMockHarness({
      stores: [storeA, storeB],
      categories: [catStaples],
      products: [storeADal, storeBDal, storeBExclusive],
    });

    for (const term of ['togari bele', 'ತೊಗರಿ ಬೇಳೆ', 'toor dal']) {
      const res = await controller.getStorefrontCatalog(
        'ravi-stores',
        StorefrontCatalogQuerySchema.parse({ q: term }),
      );
      expect(res.items).toHaveLength(1);
      expect(res.items[0]?.id).toBe(storeADal.id);
      expect(res.items[0]?.pricePaise).toBe(17_500);
      expect(res.items[0]?.storeId).toBe(storeA.id);
    }

    // Store A catalog must never leak Store B's exclusive item or Store B's prices.
    const noMatchRes = await controller.getStorefrontCatalog(
      'ravi-stores',
      StorefrontCatalogQuerySchema.parse({ q: 'Store B Special Honey' }),
    );
    expect(noMatchRes.items).toEqual([]);
    expect(withStoreCalls.every((id) => id === storeA.id)).toBe(true);

    // Verify no_results_search logs ONLY storeId + normalized term (zero PII).
    const noResultsLog = loggerSpy.mock.calls.find(
      (call) =>
        typeof call[0] === 'object' &&
        call[0] !== null &&
        (call[0] as Record<string, unknown>)['event'] === 'no_results_search',
    );
    expect(noResultsLog).toBeDefined();
    expect(noResultsLog?.[0]).toEqual({
      event: 'no_results_search',
      storeId: storeA.id,
      term: 'store b special honey',
    });
  });

  it('supports deterministic cursor pagination for storefront catalog browsing', async () => {
    const store = makeMockStore({ slug: 'ravi-stores' });
    const catStaples: MockCategoryRecord = {
      id: randomUUID(),
      slug: 'staples',
      nameEn: 'Atta, Rice & Dal',
      nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ',
      iconUrl: null,
      sortOrder: 1,
      isRestricted: false,
    };

    const item1: MockProductRecord = {
      id: '00000000-0000-4000-8000-000000000001',
      storeId: store.id,
      masterProductId: null,
      customNameEn: 'Item One',
      customNameKn: null,
      customImageUrl: null,
      categoryId: catStaples.id,
      pricePaise: 5_000,
      mrpPaise: 5_500,
      unitType: 'PACKED',
      weightStepsGrams: [],
      attributesJson: null,
      inStock: true,
      isFeatured: true,
      reviewStatus: 'APPROVED',
      masterProduct: null,
      category: catStaples,
    };
    const item2: MockProductRecord = {
      ...item1,
      id: '00000000-0000-4000-8000-000000000002',
      customNameEn: 'Item Two',
      isFeatured: false,
    };

    const { controller } = createStorefrontMockHarness({
      stores: [store],
      categories: [catStaples],
      products: [item2, item1],
    });

    const page1 = await controller.getStorefrontCatalog(
      'ravi-stores',
      StorefrontCatalogQuerySchema.parse({ limit: 1 }),
    );
    expect(page1.items.map((i) => i.id)).toEqual([item1.id]);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe(item1.id);

    const page2 = await controller.getStorefrontCatalog(
      'ravi-stores',
      StorefrontCatalogQuerySchema.parse({ limit: 1, cursor: page1.nextCursor ?? undefined }),
    );
    expect(page2.items.map((i) => i.id)).toEqual([item2.id]);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
  });

  it('returns per-store PWA manifest with start_url, short_name, and palette colors', async () => {
    const store = makeMockStore({
      slug: 'sri-lakshmi-stores',
      name: 'Sri Lakshmi Super Kirana',
      themePaletteKey: 'indigo',
      logoUrl: '/uploads/sri-lakshmi.png',
    });

    const { controller } = createStorefrontMockHarness({ stores: [store] });
    const manifest = await controller.getStorefrontManifest('sri-lakshmi-stores');

    expect(manifest.name).toBe('Sri Lakshmi Super Kirana');
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.start_url).toBe('/sri-lakshmi-stores');
    expect(manifest.scope).toBe('/sri-lakshmi-stores');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#3730A3');
    expect(manifest.background_color).toBe('#EEF2FF');
    expect(manifest.icons[0]).toEqual({
      src: '/uploads/sri-lakshmi.png',
      sizes: '512x512',
      type: 'image/png',
    });
  });
});

// Live PostgreSQL + pg_trgm + RLS cross-store isolation test (runs in CI where DATABASE_URL is set)
const hasDb = Boolean(process.env['DATABASE_URL']);
if (process.env['CI'] === 'true' && !hasDb) {
  throw new Error('DATABASE_URL must be set in CI to run A-02 live pg_trgm & RLS tests.');
}

describe.skipIf(!hasDb)('A-02 StorefrontService (live Postgres pg_trgm & RLS isolation)', () => {
  const prisma = new PrismaService();
  const featureFlags = new FeatureFlagService(prisma, new InMemoryFeatureFlagCacheAdapter());
  const adSlots = new AdSlotService(prisma, featureFlags);
  const service = new StorefrontService(prisma, featureFlags, adSlots);

  const suffix = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdStoreIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdMasterProductIds: string[] = [];

  afterAll(async () => {
    await prisma.withSystem(async (tx) => {
      if (createdStoreIds.length > 0) {
        await tx.storeProduct.deleteMany({ where: { storeId: { in: createdStoreIds } } });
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

  it('matches Kanglish, Kannada, English, and fuzzy pg_trgm terms while enforcing cross-store RLS isolation', async () => {
    const setup = await prisma.withSystem(async (tx) => {
      const ownerA = await tx.user.create({
        data: { phone: `+919840${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const ownerB = await tx.user.create({
        data: { phone: `+919841${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const ownerC = await tx.user.create({
        data: { phone: `+919842${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      createdUserIds.push(ownerA.id, ownerB.id, ownerC.id);

      const storeA = await tx.store.create({
        data: {
          slug: `sf-rls-a-${suffix}`,
          name: `Storefront Alpha ${suffix}`,
          ownerUserId: ownerA.id,
          phone: ownerA.phone,
          addressLine: '1st Cross, Malleshwaram',
          city: 'Bengaluru',
          pincode: '560003',
          deliveryPincodes: ['560003'],
          status: 'LIVE',
          isOpenNow: true,
        },
      });
      const storeB = await tx.store.create({
        data: {
          slug: `sf-rls-b-${suffix}`,
          name: `Storefront Beta ${suffix}`,
          ownerUserId: ownerB.id,
          phone: ownerB.phone,
          addressLine: '2nd Cross, Jayanagar',
          city: 'Bengaluru',
          pincode: '560011',
          deliveryPincodes: ['560011'],
          status: 'LIVE',
          isOpenNow: true,
        },
      });
      const storeSuspended = await tx.store.create({
        data: {
          slug: `sf-rls-susp-${suffix}`,
          name: `Storefront Suspended ${suffix}`,
          ownerUserId: ownerC.id,
          phone: ownerC.phone,
          addressLine: '3rd Cross, Indiranagar',
          city: 'Bengaluru',
          pincode: '560038',
          deliveryPincodes: ['560038'],
          status: 'SUSPENDED',
          isOpenNow: true,
        },
      });
      createdStoreIds.push(storeA.id, storeB.id, storeSuspended.id);

      const category = await tx.masterCategory.create({
        data: {
          slug: `sf-staples-${suffix}`,
          nameEn: 'Storefront Staples',
          nameKn: 'ದಿನಸಿ',
        },
      });
      createdCategoryIds.push(category.id);

      const toorDal = await tx.masterProduct.create({
        data: {
          categoryId: category.id,
          brand: 'ParamTest',
          nameEn: `Toor Dal ${suffix}`,
          nameKn: 'ತೊಗರಿ ಬೇಳೆ',
          synonyms: ['togari bele', 'toor dal', 'arhar dal'],
          unitType: 'LOOSE_WEIGHT',
          packSizeLabel: '1 kg',
          mrpPaise: 19_000,
          netQuantityLabel: '1 kg',
          status: 'ACTIVE',
        },
      });
      const storeBOnlyItem = await tx.masterProduct.create({
        data: {
          categoryId: category.id,
          brand: 'BetaOnly',
          nameEn: `Exclusive Jaggery ${suffix}`,
          nameKn: 'ಬೆಲ್ಲ',
          synonyms: ['bella', 'jaggery'],
          unitType: 'PACKED',
          packSizeLabel: '500 g',
          mrpPaise: 9_000,
          netQuantityLabel: '500 g',
          status: 'ACTIVE',
        },
      });
      createdMasterProductIds.push(toorDal.id, storeBOnlyItem.id);

      await tx.storeProduct.create({
        data: {
          storeId: storeA.id,
          masterProductId: toorDal.id,
          categoryId: category.id,
          pricePaise: 17_500,
          mrpPaise: 19_000,
          unitType: 'LOOSE_WEIGHT',
          weightStepsGrams: [250, 500, 1000],
          inStock: true,
          reviewStatus: 'APPROVED',
        },
      });
      await tx.storeProduct.createMany({
        data: [
          {
            storeId: storeB.id,
            masterProductId: toorDal.id,
            categoryId: category.id,
            pricePaise: 19_500,
            mrpPaise: 19_000,
            unitType: 'LOOSE_WEIGHT',
            weightStepsGrams: [250, 500, 1000],
            inStock: true,
            reviewStatus: 'APPROVED',
          },
          {
            storeId: storeB.id,
            masterProductId: storeBOnlyItem.id,
            categoryId: category.id,
            pricePaise: 8_500,
            mrpPaise: 9_000,
            unitType: 'PACKED',
            weightStepsGrams: [],
            inStock: true,
            reviewStatus: 'APPROVED',
          },
        ],
      });

      return { storeA, storeB, storeSuspended, toorDal };
    });

    // Real PostgreSQL pg_trgm + synonyms search for Kanglish, Kannada, English, and fuzzy typo.
    for (const term of ['togari bele', 'ತೊಗರಿ ಬೇಳೆ', 'toor dal', 'togri bele']) {
      const res = await service.getStorefrontCatalog(
        setup.storeA.slug,
        StorefrontCatalogQuerySchema.parse({ q: term }),
      );
      expect(res.items.length).toBeGreaterThanOrEqual(1);
      expect(res.items[0]?.masterProductId).toBe(setup.toorDal.id);
      expect(res.items[0]?.pricePaise).toBe(17_500);
      expect(res.items.every((item) => item.storeId === setup.storeA.id)).toBe(true);
    }

    // Store A never sees Store B's exclusive item or Store B's price (19_500).
    const leakCheck = await service.getStorefrontCatalog(
      setup.storeA.slug,
      StorefrontCatalogQuerySchema.parse({ q: `Exclusive Jaggery ${suffix}` }),
    );
    expect(leakCheck.items).toEqual([]);

    // Suspended store returns 404.
    await expect(service.getStorefrontProfile(setup.storeSuspended.slug)).rejects.toThrow(
      NotFoundException,
    );
  });
});
