import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@paramkirana/db';
import {
  type StoreHours,
  type StoreThemePalette,
  type StorefrontCatalogQuery,
  type StoreVertical,
  type UnitType,
  resolveThemePalette,
} from '@paramkirana/shared';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { AdSlotService, type StoreAdSlotView } from '../ad-slots/ad-slots.service';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';
import { computeStoreOpenNow, parseStoreHours } from './storefront-hours.util';
import {
  escapeSqlLikePattern,
  normalizeSearchTerm,
  normalizeStoreSlug,
} from './storefront-search.util';

const MAX_SLUG_LENGTH = 100;

const PUBLIC_STORE_SELECT = {
  id: true,
  slug: true,
  vertical: true,
  name: true,
  tagline: true,
  logoUrl: true,
  bannerUrl: true,
  themePaletteKey: true,
  phone: true,
  whatsappNumber: true,
  whatsappOptIn: true,
  addressLine: true,
  landmark: true,
  city: true,
  pincode: true,
  lat: true,
  lng: true,
  fssaiNumber: true,
  upiId: true,
  upiPayeeName: true,
  status: true,
  isOpenNow: true,
  hoursJson: true,
  supportsPickup: true,
  supportsDelivery: true,
  deliveryPincodes: true,
  minOrderPaise: true,
  deliveryFeePaise: true,
  freeDeliveryAbovePaise: true,
  defaultLanguage: true,
} as const satisfies Prisma.StoreSelect;

type PublicStoreRow = Prisma.StoreGetPayload<{ select: typeof PUBLIC_STORE_SELECT }>;

const STOREFRONT_PRODUCT_INCLUDE = {
  masterProduct: {
    select: {
      id: true,
      brand: true,
      nameEn: true,
      nameKn: true,
      packSizeLabel: true,
      netQuantityLabel: true,
      countryOfOrigin: true,
      manufacturer: true,
      imageUrl: true,
      variantLabel: true,
    },
  },
  category: {
    select: {
      id: true,
      slug: true,
      nameEn: true,
      nameKn: true,
    },
  },
} as const satisfies Prisma.StoreProductInclude;

type StorefrontProductRow = Prisma.StoreProductGetPayload<{
  include: typeof STOREFRONT_PRODUCT_INCLUDE;
}>;

export interface PincodeStoreCard {
  id: string;
  slug: string;
  vertical: StoreVertical;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  themePaletteKey: string;
  theme: StoreThemePalette;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  isOpenNow: boolean;
  supportsPickup: boolean;
  supportsDelivery: boolean;
  minOrderPaise: number;
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
  fssaiNumber: string | null;
  defaultLanguage: string;
}

export interface StorefrontCategorySummary {
  id: string;
  slug: string;
  nameEn: string;
  nameKn: string;
  iconUrl: string | null;
  sortOrder: number;
  itemCount: number;
}

export interface StorefrontProfileResponse {
  id: string;
  slug: string;
  vertical: StoreVertical;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  themePaletteKey: string;
  theme: StoreThemePalette;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  fssaiNumber: string | null;
  isOpenNow: boolean;
  hours: StoreHours | null;
  deliveryRules: {
    supportsPickup: boolean;
    supportsDelivery: boolean;
    deliveryPincodes: string[];
    minOrderPaise: number;
    deliveryFeePaise: number;
    freeDeliveryAbovePaise: number | null;
  };
  upi: {
    upiId: string | null;
    upiPayeeName: string | null;
  };
  contact: {
    phone: string;
    whatsappOptIn: boolean;
    whatsappNumber: string | null;
  };
  defaultLanguage: string;
  featureFlags: Record<string, unknown>;
  adSlots: StoreAdSlotView[];
  categories: StorefrontCategorySummary[];
}

export interface StorefrontCatalogItem {
  id: string;
  storeId: string;
  masterProductId: string | null;
  categoryId: string;
  category: {
    id: string;
    slug: string;
    nameEn: string;
    nameKn: string;
  };
  brand: string | null;
  nameEn: string;
  nameKn: string | null;
  imageUrl: string | null;
  unitType: UnitType;
  packSizeLabel: string | null;
  netQuantityLabel: string | null;
  variantLabel: string | null;
  countryOfOrigin: string;
  manufacturer: string | null;
  pricePaise: number;
  mrpPaise: number;
  weightStepsGrams: number[];
  attributesJson: unknown;
  inStock: boolean;
  isFeatured: boolean;
}

export interface StorefrontCatalogResponse {
  storeId: string;
  storeSlug: string;
  items: StorefrontCatalogItem[];
  nextCursor: string | null;
  hasMore: boolean;
  query: string | null;
}

export interface StorefrontManifestResponse {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  lang: string;
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
  }>;
}

function buildShortName(storeName: string): string {
  const trimmed = storeName.trim();
  if (trimmed.length <= 12) {
    return trimmed;
  }
  return trimmed.slice(0, 12).trim();
}

function mapCatalogRow(row: StorefrontProductRow): StorefrontCatalogItem {
  const mp = row.masterProduct;
  return {
    id: row.id,
    storeId: row.storeId,
    masterProductId: row.masterProductId,
    categoryId: row.categoryId,
    category: row.category,
    brand: mp?.brand ?? null,
    nameEn: row.customNameEn ?? mp?.nameEn ?? 'Unnamed item',
    nameKn: row.customNameKn ?? mp?.nameKn ?? null,
    imageUrl: row.customImageUrl ?? mp?.imageUrl ?? null,
    unitType: row.unitType,
    packSizeLabel: mp?.packSizeLabel ?? null,
    netQuantityLabel: mp?.netQuantityLabel ?? null,
    variantLabel: mp?.variantLabel ?? null,
    countryOfOrigin: mp?.countryOfOrigin ?? 'India',
    manufacturer: mp?.manufacturer ?? null,
    pricePaise: row.pricePaise,
    mrpPaise: row.mrpPaise,
    weightStepsGrams: row.weightStepsGrams,
    attributesJson: row.attributesJson,
    inStock: row.inStock,
    isFeatured: row.isFeatured,
  };
}

@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagService,
    private readonly adSlots: AdSlotService,
  ) {}

  private async resolveLiveStoreBySlug(rawSlug: string): Promise<PublicStoreRow> {
    const slug = normalizeStoreSlug(rawSlug);
    if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const store = await this.prisma.withSystem((tx) =>
      tx.store.findUnique({
        where: { slug },
        select: PUBLIC_STORE_SELECT,
      }),
    );

    if (!store || store.status !== 'LIVE') {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    return store;
  }

  async findStoresByPincode(
    pincode: string,
    nowUtc: Date = new Date(),
  ): Promise<{ pincode: string; stores: PincodeStoreCard[] }> {
    const rows = await this.prisma.withSystem((tx) =>
      tx.store.findMany({
        where: {
          status: 'LIVE',
          OR: [{ pincode }, { deliveryPincodes: { has: pincode } }],
        },
        select: PUBLIC_STORE_SELECT,
      }),
    );

    const cards: PincodeStoreCard[] = rows.map((store) => {
      const theme = resolveThemePalette(store.themePaletteKey);
      return {
        id: store.id,
        slug: store.slug,
        vertical: store.vertical,
        name: store.name,
        tagline: store.tagline,
        logoUrl: store.logoUrl,
        themePaletteKey: theme.key,
        theme,
        addressLine: store.addressLine,
        landmark: store.landmark,
        city: store.city,
        pincode: store.pincode,
        isOpenNow: computeStoreOpenNow(store.isOpenNow, store.hoursJson, nowUtc),
        supportsPickup: store.supportsPickup,
        supportsDelivery: store.supportsDelivery,
        minOrderPaise: store.minOrderPaise,
        deliveryFeePaise: store.deliveryFeePaise,
        freeDeliveryAbovePaise: store.freeDeliveryAbovePaise,
        fssaiNumber: store.fssaiNumber,
        defaultLanguage: store.defaultLanguage,
      };
    });

    cards.sort((a, b) => {
      if (a.isOpenNow !== b.isOpenNow) {
        return a.isOpenNow ? -1 : 1;
      }
      const nameCompare = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      if (nameCompare !== 0) {
        return nameCompare;
      }
      return a.slug.localeCompare(b.slug);
    });

    return { pincode, stores: cards };
  }

  async getStorefrontProfile(
    slug: string,
    nowUtc: Date = new Date(),
  ): Promise<StorefrontProfileResponse> {
    const store = await this.resolveLiveStoreBySlug(slug);
    const theme = resolveThemePalette(store.themePaletteKey);

    const [featureFlags, adSlots, categories] = await Promise.all([
      this.featureFlags.getEffectiveFlags(store.id, store.city),
      this.adSlots.getSlotsForStorePage(store.id, store.city, 'STORE_HOME'),
      this.prisma.withStore(store.id, async (tx) => {
        const grouped = await tx.storeProduct.groupBy({
          by: ['categoryId'],
          where: {
            storeId: store.id,
            inStock: true,
            reviewStatus: 'APPROVED',
            category: { isRestricted: false },
            OR: [
              { masterProductId: null },
              { masterProduct: { status: 'ACTIVE', isRestricted: false } },
            ],
          },
          _count: { _all: true },
        });

        if (grouped.length === 0) {
          return [];
        }

        const countByCategoryId = new Map<string, number>();
        for (const group of grouped) {
          countByCategoryId.set(group.categoryId, group._count._all);
        }

        const categoryRows = await tx.masterCategory.findMany({
          where: {
            id: { in: Array.from(countByCategoryId.keys()) },
            isRestricted: false,
          },
          select: {
            id: true,
            slug: true,
            nameEn: true,
            nameKn: true,
            iconUrl: true,
            sortOrder: true,
          },
          orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
        });

        return categoryRows.map((cat) => ({
          id: cat.id,
          slug: cat.slug,
          nameEn: cat.nameEn,
          nameKn: cat.nameKn,
          iconUrl: cat.iconUrl,
          sortOrder: cat.sortOrder,
          itemCount: countByCategoryId.get(cat.id) ?? 0,
        }));
      }),
    ]);

    return {
      id: store.id,
      slug: store.slug,
      vertical: store.vertical,
      name: store.name,
      tagline: store.tagline,
      logoUrl: store.logoUrl,
      bannerUrl: store.bannerUrl,
      themePaletteKey: theme.key,
      theme,
      addressLine: store.addressLine,
      landmark: store.landmark,
      city: store.city,
      pincode: store.pincode,
      lat: store.lat,
      lng: store.lng,
      fssaiNumber: store.fssaiNumber,
      isOpenNow: computeStoreOpenNow(store.isOpenNow, store.hoursJson, nowUtc),
      hours: parseStoreHours(store.hoursJson),
      deliveryRules: {
        supportsPickup: store.supportsPickup,
        supportsDelivery: store.supportsDelivery,
        deliveryPincodes: store.deliveryPincodes,
        minOrderPaise: store.minOrderPaise,
        deliveryFeePaise: store.deliveryFeePaise,
        freeDeliveryAbovePaise: store.freeDeliveryAbovePaise,
      },
      upi: {
        upiId: store.upiId,
        upiPayeeName: store.upiPayeeName,
      },
      contact: {
        phone: store.phone,
        whatsappOptIn: store.whatsappOptIn,
        whatsappNumber: store.whatsappOptIn ? store.whatsappNumber : null,
      },
      defaultLanguage: store.defaultLanguage,
      featureFlags,
      adSlots,
      categories,
    };
  }

  async getStorefrontCatalog(
    slug: string,
    query: StorefrontCatalogQuery,
  ): Promise<StorefrontCatalogResponse> {
    const store = await this.resolveLiveStoreBySlug(slug);
    const normalizedQ = query.q ? normalizeSearchTerm(query.q) : undefined;

    if (!normalizedQ) {
      const browseResult = await this.prisma.withStore(store.id, async (tx) => {
        const rows = await tx.storeProduct.findMany({
          where: {
            storeId: store.id,
            inStock: true,
            reviewStatus: 'APPROVED',
            ...(query.categoryId ? { categoryId: query.categoryId } : {}),
            ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
            category: { isRestricted: false },
            OR: [
              { masterProductId: null },
              { masterProduct: { status: 'ACTIVE', isRestricted: false } },
            ],
          },
          include: STOREFRONT_PRODUCT_INCLUDE,
          orderBy: [{ isFeatured: 'desc' }, { id: 'asc' }],
          take: query.limit + 1,
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        });

        const hasMore = rows.length > query.limit;
        const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
        const nextCursor = hasMore ? (pageRows[pageRows.length - 1]?.id ?? null) : null;

        return {
          items: pageRows.map(mapCatalogRow),
          nextCursor,
          hasMore,
        };
      });

      return {
        storeId: store.id,
        storeSlug: store.slug,
        items: browseResult.items,
        nextCursor: browseResult.nextCursor,
        hasMore: browseResult.hasMore,
        query: null,
      };
    }

    const escaped = escapeSqlLikePattern(normalizedQ);
    const likePattern = `%${escaped}%`;
    const prefixPattern = `${escaped}%`;

    const searchResult = await this.prisma.withStore(store.id, async (tx) => {
      const categoryClause = query.categoryId
        ? Prisma.sql`AND sp.category_id = ${query.categoryId}::uuid`
        : Prisma.empty;
      const featuredClause =
        query.featured !== undefined
          ? Prisma.sql`AND sp.is_featured = ${query.featured}`
          : Prisma.empty;

      const matchedRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT sp.id
        FROM store_products sp
        LEFT JOIN master_products mp ON mp.id = sp.master_product_id
        INNER JOIN master_categories mc ON mc.id = sp.category_id
        WHERE sp.store_id = ${store.id}::uuid
          AND sp.in_stock = true
          AND sp.review_status = 'APPROVED'
          AND mc.is_restricted = false
          AND (mp.id IS NULL OR (mp.status = 'ACTIVE' AND mp.is_restricted = false))
          ${categoryClause}
          ${featuredClause}
          AND (
            LOWER(COALESCE(sp.custom_name_en, mp.name_en, '')) LIKE ${likePattern} ESCAPE '\\'
            OR LOWER(COALESCE(sp.custom_name_kn, mp.name_kn, '')) LIKE ${likePattern} ESCAPE '\\'
            OR LOWER(COALESCE(mp.brand, '')) LIKE ${likePattern} ESCAPE '\\'
            OR LOWER(COALESCE(mp.pack_size_label, '')) LIKE ${likePattern} ESCAPE '\\'
            OR COALESCE(mp.synonyms, ARRAY[]::text[]) @> ARRAY[${normalizedQ}]::text[]
            OR EXISTS (
              SELECT 1
              FROM unnest(COALESCE(mp.synonyms, ARRAY[]::text[])) AS syn
              WHERE LOWER(syn) LIKE ${likePattern} ESCAPE '\\'
                 OR similarity(LOWER(syn), ${normalizedQ}) >= 0.3
            )
            OR similarity(LOWER(COALESCE(sp.custom_name_en, mp.name_en, '')), ${normalizedQ}) >= 0.28
            OR similarity(LOWER(COALESCE(sp.custom_name_kn, mp.name_kn, '')), ${normalizedQ}) >= 0.28
          )
        ORDER BY
          CASE
            WHEN COALESCE(mp.synonyms, ARRAY[]::text[]) @> ARRAY[${normalizedQ}]::text[] THEN 3
            WHEN LOWER(COALESCE(sp.custom_name_en, mp.name_en, '')) LIKE ${prefixPattern} ESCAPE '\\'
              OR LOWER(COALESCE(sp.custom_name_kn, mp.name_kn, '')) LIKE ${prefixPattern} ESCAPE '\\' THEN 2
            ELSE 1
          END DESC,
          GREATEST(
            similarity(LOWER(COALESCE(sp.custom_name_en, mp.name_en, '')), ${normalizedQ}),
            similarity(LOWER(COALESCE(sp.custom_name_kn, mp.name_kn, '')), ${normalizedQ}),
            COALESCE(
              (SELECT MAX(similarity(LOWER(syn), ${normalizedQ})) FROM unnest(COALESCE(mp.synonyms, ARRAY[]::text[])) AS syn),
              0
            )
          ) DESC,
          sp.is_featured DESC,
          sp.id ASC
      `);

      const orderedIds = matchedRows.map((r) => r.id);
      let startIndex = 0;
      if (query.cursor) {
        const cursorIdx = orderedIds.indexOf(query.cursor);
        startIndex = cursorIdx >= 0 ? cursorIdx + 1 : orderedIds.length;
      }

      const sliceWithLookahead = orderedIds.slice(startIndex, startIndex + query.limit + 1);
      const hasMore = sliceWithLookahead.length > query.limit;
      const pageIds = hasMore ? sliceWithLookahead.slice(0, query.limit) : sliceWithLookahead;
      const nextCursor = hasMore ? (pageIds[pageIds.length - 1] ?? null) : null;

      if (pageIds.length === 0) {
        return { items: [] as StorefrontCatalogItem[], nextCursor: null, hasMore: false };
      }

      const hydratedRows = await tx.storeProduct.findMany({
        where: {
          storeId: store.id,
          id: { in: pageIds },
        },
        include: STOREFRONT_PRODUCT_INCLUDE,
      });

      const byId = new Map<string, StorefrontProductRow>();
      for (const row of hydratedRows) {
        byId.set(row.id, row);
      }

      const items: StorefrontCatalogItem[] = [];
      for (const id of pageIds) {
        const row = byId.get(id);
        if (row) {
          items.push(mapCatalogRow(row));
        }
      }

      return { items, nextCursor, hasMore };
    });

    if (searchResult.items.length === 0 && !query.cursor) {
      appLogger.info(
        {
          event: 'no_results_search',
          storeId: store.id,
          term: normalizedQ,
        },
        'Storefront catalog search returned no results',
      );
    }

    return {
      storeId: store.id,
      storeSlug: store.slug,
      items: searchResult.items,
      nextCursor: searchResult.nextCursor,
      hasMore: searchResult.hasMore,
      query: normalizedQ,
    };
  }

  async getStorefrontManifest(slug: string): Promise<StorefrontManifestResponse> {
    const store = await this.resolveLiveStoreBySlug(slug);
    const theme = resolveThemePalette(store.themePaletteKey);
    const icons: StorefrontManifestResponse['icons'] = [];

    if (store.logoUrl) {
      icons.push({
        src: store.logoUrl,
        sizes: '512x512',
        type: store.logoUrl.endsWith('.png') ? 'image/png' : 'image/webp',
      });
    }

    icons.push(
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    );

    return {
      name: store.name,
      short_name: buildShortName(store.name),
      description:
        store.tagline ?? `${store.name} — Order groceries online for pickup or delivery.`,
      start_url: `/${store.slug}`,
      scope: `/${store.slug}`,
      display: 'standalone',
      background_color: theme.surfaceHex,
      theme_color: theme.primaryHex,
      lang: store.defaultLanguage,
      icons,
    };
  }
}
