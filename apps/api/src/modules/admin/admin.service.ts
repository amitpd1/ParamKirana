import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@paramkirana/db';
import {
  type AdminAuditLogsQuery,
  type AdminCustomItemsQuery,
  type AdminImportMasterCatalogInput,
  type AdminMasterCatalogQuery,
  type AdminMasterProductImportItem,
  AdminMasterProductImportItemSchema,
  type AdminOrdersMonitorQuery,
  type AdminReviewCustomItemInput,
  type AdminStoresQuery,
  type AdminUpdateMasterProductInput,
  type AdminUpdateStoreStatusInput,
  EscalationConfigSchema,
  RestrictedItemError,
  type UpdateFeatureFlagInput,
  assertNotRestrictedItem,
  maskPhone,
  verticalRequiresFssai,
} from '@paramkirana/shared';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { DOMAIN_EVENTS, type StoreFlagsUpdatedEvent } from '../../events/domain-events';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';
import { parseMasterCatalogCsv } from './csv-catalog.util';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FSSAI_REGEX = /^\d{14}$/;
const STUCK_PLACED_THRESHOLD_SECONDS = 120;

export interface CatalogImportRowError {
  row: number;
  code: 'VALIDATION_ERROR' | 'RESTRICTED_ITEM_BLOCKED' | 'UNKNOWN_CATEGORY';
  message: string;
  field?: string;
}

export interface AdminFeatureFlagOverrideView {
  id: string;
  flagId: string;
  scopeType: 'CITY' | 'STORE';
  scopeId: string;
  value: unknown;
  updatedAt: string;
}

export interface AdminFeatureFlagView {
  id: string;
  key: string;
  description: string;
  defaultValue: unknown;
  killSwitch: boolean;
  updatedAt: string;
  overrides: AdminFeatureFlagOverrideView[];
}

export interface AdminMasterProductView {
  id: string;
  categoryId: string;
  vertical: string;
  brand: string;
  nameEn: string;
  nameKn: string;
  synonyms: string[];
  unitType: string;
  variantGroupId: string | null;
  variantLabel: string | null;
  attributesJson: unknown;
  packSizeLabel: string;
  mrpPaise: number;
  barcodes: string[];
  imageUrl: string | null;
  gstRateBps: number | null;
  hsnCode: string | null;
  fssaiCategory: string | null;
  manufacturer: string | null;
  packer: string | null;
  countryOfOrigin: string;
  netQuantityLabel: string;
  isRestricted: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
  category?: {
    id: string;
    slug: string;
    nameEn: string;
    nameKn: string;
  };
}

export interface AdminCustomItemView {
  id: string;
  storeId: string;
  masterProductId: string | null;
  customNameEn: string | null;
  customNameKn: string | null;
  customImageUrl: string | null;
  categoryId: string;
  pricePaise: number;
  mrpPaise: number;
  unitType: string;
  weightStepsGrams: number[];
  attributesJson: unknown;
  inStock: boolean;
  isFeatured: boolean;
  reviewStatus: string;
  updatedAt: string;
  store: { id: string; slug: string; name: string; city: string };
  category: { id: string; slug: string; nameEn: string; nameKn: string };
}

export interface AdminAuditLogView {
  id: string;
  storeId: string | null;
  actorUserId: string | null;
  actorType: string;
  action: string;
  toolName: string | null;
  agentActionId: string | null;
  entityType: string;
  entityId: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function normalizeFlagScopeId(scopeType: 'CITY' | 'STORE', rawScopeId: string): string {
  const trimmed = rawScopeId.trim();
  return scopeType === 'CITY' ? trimmed.toLowerCase() : trimmed;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private assertUuid(value: string, code: string): void {
    if (!UUID_REGEX.test(value)) {
      throw new BadRequestException({ code, message: 'Invalid UUID identifier.' });
    }
  }

  async listStores(query: AdminStoresQuery) {
    return this.prisma.withSystem(async (tx) => {
      const where: Prisma.StoreWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
        ...(query.pincode ? { pincode: query.pincode } : {}),
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: 'insensitive' } },
                { slug: { contains: query.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const rows = await tx.store.findMany({
        where,
        select: {
          id: true,
          slug: true,
          vertical: true,
          name: true,
          city: true,
          pincode: true,
          addressLine: true,
          fssaiNumber: true,
          upiId: true,
          upiPayeeName: true,
          logoUrl: true,
          status: true,
          isOpenNow: true,
          phone: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { products: true, orders: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

      return {
        stores: page.map(({ phone, createdAt, updatedAt, _count, ...rest }) => ({
          ...rest,
          phoneMasked: maskPhone(phone),
          productCount: _count.products,
          orderCount: _count.orders,
          createdAt: createdAt.toISOString(),
          updatedAt: updatedAt.toISOString(),
        })),
        nextCursor,
        hasMore,
      };
    });
  }

  async updateStoreStatus(
    actor: AccessTokenPayload,
    storeId: string,
    input: AdminUpdateStoreStatusInput,
  ) {
    this.assertUuid(storeId, 'INVALID_STORE_ID');

    const updated = await this.prisma.withSystem(async (tx) => {
      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: {
          id: true,
          slug: true,
          name: true,
          vertical: true,
          fssaiNumber: true,
          status: true,
          isOpenNow: true,
        },
      });

      if (!store) {
        throw new NotFoundException({ code: 'STORE_NOT_FOUND', message: 'Store not found.' });
      }

      const effectiveVertical = input.vertical ?? store.vertical;
      if (
        input.status === 'LIVE' &&
        verticalRequiresFssai(effectiveVertical) &&
        (!store.fssaiNumber || !FSSAI_REGEX.test(store.fssaiNumber))
      ) {
        throw new UnprocessableEntityException({
          code: 'FSSAI_REQUIRED_FOR_LIVE',
          message:
            'Food stores require a valid 14-digit FSSAI number before being set to LIVE (or reclassify as a non-food vertical).',
          vertical: effectiveVertical,
        });
      }

      const nextIsOpenNow = input.status === 'SUSPENDED' ? false : store.isOpenNow;
      const saved = await tx.store.update({
        where: { id: store.id },
        data: {
          status: input.status,
          vertical: effectiveVertical,
          isOpenNow: nextIsOpenNow,
        },
        select: {
          id: true,
          slug: true,
          name: true,
          vertical: true,
          fssaiNumber: true,
          status: true,
          isOpenNow: true,
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          storeId: store.id,
          actorUserId: actor.sub,
          actorType: 'ADMIN',
          action: 'ADMIN_UPDATE_STORE_STATUS',
          entityType: 'Store',
          entityId: store.id,
          beforeJson: {
            status: store.status,
            vertical: store.vertical,
            isOpenNow: store.isOpenNow,
          },
          afterJson: {
            status: saved.status,
            vertical: saved.vertical,
            isOpenNow: saved.isOpenNow,
            ...(input.reason ? { reason: input.reason } : {}),
          },
        },
      });

      return saved;
    });

    appLogger.info(
      {
        event: 'admin_store_status_updated',
        adminUserId: actor.sub,
        storeId: updated.id,
        status: updated.status,
      },
      'Admin updated store status',
    );

    return {
      store: {
        ...updated,
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  async importMasterCatalog(actor: AccessTokenPayload, input: AdminImportMasterCatalogInput) {
    const rawRows: Array<{ rowNumber: number; raw: Record<string, unknown> }> = input.csv
      ? parseMasterCatalogCsv(input.csv)
      : (input.items ?? []).map((item, idx) => ({ rowNumber: idx + 1, raw: item }));

    if (rawRows.length === 0) {
      throw new BadRequestException({
        code: 'EMPTY_CATALOG_IMPORT',
        message: 'No product rows found in import payload.',
      });
    }

    const categories = await this.prisma.withSystem((tx) =>
      tx.masterCategory.findMany({
        select: { id: true, slug: true, isRestricted: true },
      }),
    );
    const categoryBySlug = new Map(categories.map((c) => [c.slug.toLowerCase(), c]));

    const errors: CatalogImportRowError[] = [];
    const validatedRows: Array<{
      rowNumber: number;
      categoryId: string;
      item: AdminMasterProductImportItem;
    }> = [];

    for (const entry of rawRows) {
      const parsed = AdminMasterProductImportItemSchema.safeParse(entry.raw);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            row: entry.rowNumber,
            code: 'VALIDATION_ERROR',
            field: issue.path.join('.'),
            message: issue.message,
          });
        }
        continue;
      }

      const item = parsed.data;
      const slugKey = item.categorySlug.toLowerCase();
      const category = categoryBySlug.get(slugKey);

      try {
        assertNotRestrictedItem({
          name: `${item.brand} ${item.nameEn} ${item.nameKn}`,
          categorySlug: slugKey,
          tags: item.synonyms,
        });
      } catch (error) {
        const reason =
          error instanceof RestrictedItemError ? error.message : 'Restricted product blocked.';
        errors.push({
          row: entry.rowNumber,
          code: 'RESTRICTED_ITEM_BLOCKED',
          message: reason,
        });
        continue;
      }

      if (!category) {
        errors.push({
          row: entry.rowNumber,
          code: 'UNKNOWN_CATEGORY',
          field: 'categorySlug',
          message: `Category '${item.categorySlug}' does not exist.`,
        });
        continue;
      }

      if (category.isRestricted) {
        errors.push({
          row: entry.rowNumber,
          code: 'RESTRICTED_ITEM_BLOCKED',
          field: 'categorySlug',
          message: `Category '${item.categorySlug}' is restricted.`,
        });
        continue;
      }

      validatedRows.push({
        rowNumber: entry.rowNumber,
        categoryId: category.id,
        item,
      });
    }

    if (errors.length > 0) {
      throw new UnprocessableEntityException({
        code: 'CATALOG_IMPORT_VALIDATION_FAILED',
        message: `Catalog import rejected with ${errors.length} validation/policy error(s).`,
        errors,
      });
    }

    const batchId = randomUUID();
    const summary = await this.prisma.withSystem(async (tx) => {
      let createdCount = 0;
      let updatedCount = 0;

      for (const { categoryId, item } of validatedRows) {
        const normalizedSynonyms = Array.from(
          new Set(item.synonyms.map((s) => s.trim().toLowerCase()).filter(Boolean)),
        );

        const existing = await tx.masterProduct.findFirst({
          where:
            item.barcodes.length > 0
              ? {
                  OR: [
                    { barcodes: { hasSome: item.barcodes } },
                    {
                      categoryId,
                      brand: item.brand,
                      nameEn: item.nameEn,
                      packSizeLabel: item.packSizeLabel,
                    },
                  ],
                }
              : {
                  categoryId,
                  brand: item.brand,
                  nameEn: item.nameEn,
                  packSizeLabel: item.packSizeLabel,
                },
          select: { id: true },
        });

        const payload = {
          categoryId,
          vertical: item.vertical,
          brand: item.brand,
          nameEn: item.nameEn,
          nameKn: item.nameKn,
          synonyms: normalizedSynonyms,
          unitType: item.unitType,
          packSizeLabel: item.packSizeLabel,
          mrpPaise: item.mrpPaise,
          barcodes: item.barcodes,
          imageUrl: item.imageUrl ?? null,
          gstRateBps: item.gstRateBps ?? null,
          hsnCode: item.hsnCode ?? null,
          fssaiCategory: item.fssaiCategory ?? null,
          manufacturer: item.manufacturer ?? null,
          packer: item.packer ?? null,
          countryOfOrigin: item.countryOfOrigin,
          netQuantityLabel: item.netQuantityLabel,
          variantLabel: item.variantLabel ?? null,
          isRestricted: false,
          status: 'ACTIVE' as const,
        };

        if (existing) {
          await tx.masterProduct.update({
            where: { id: existing.id },
            data: payload,
          });
          updatedCount += 1;
        } else {
          await tx.masterProduct.create({
            data: payload,
          });
          createdCount += 1;
        }
      }

      await tx.auditLog.create({
        data: {
          storeId: null,
          actorUserId: actor.sub,
          actorType: 'ADMIN',
          action: 'ADMIN_IMPORT_MASTER_CATALOG',
          entityType: 'MasterProductBatch',
          entityId: batchId,
          afterJson: {
            createdCount,
            updatedCount,
            totalRows: validatedRows.length,
          },
        },
      });

      return { batchId, createdCount, updatedCount, totalRows: validatedRows.length };
    });

    appLogger.info(
      {
        event: 'admin_master_catalog_imported',
        adminUserId: actor.sub,
        ...summary,
      },
      'Admin imported master catalog products',
    );

    return summary;
  }

  async listMasterCatalog(query: AdminMasterCatalogQuery): Promise<{
    products: AdminMasterProductView[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    return this.prisma.withSystem(async (tx) => {
      const where: Prisma.MasterProductWhereInput = {
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.q
          ? {
              OR: [
                { nameEn: { contains: query.q, mode: 'insensitive' } },
                { nameKn: { contains: query.q, mode: 'insensitive' } },
                { brand: { contains: query.q, mode: 'insensitive' } },
                { synonyms: { has: query.q.toLowerCase() } },
              ],
            }
          : {}),
      };

      const rows = await tx.masterProduct.findMany({
        where,
        include: {
          category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

      return {
        products: page.map((p) => ({
          ...p,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        })),
        nextCursor,
        hasMore,
      };
    });
  }

  async updateMasterProduct(
    actor: AccessTokenPayload,
    productId: string,
    input: AdminUpdateMasterProductInput,
  ): Promise<{ product: AdminMasterProductView }> {
    this.assertUuid(productId, 'INVALID_PRODUCT_ID');

    const updated = await this.prisma.withSystem(async (tx) => {
      const existing = await tx.masterProduct.findUnique({
        where: { id: productId },
        include: { category: { select: { id: true, slug: true, isRestricted: true } } },
      });

      if (!existing) {
        throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Master product not found.' });
      }

      let categorySlug = existing.category.slug;
      if (input.categoryId && input.categoryId !== existing.categoryId) {
        const nextCat = await tx.masterCategory.findUnique({
          where: { id: input.categoryId },
          select: { id: true, slug: true, isRestricted: true },
        });
        if (!nextCat) {
          throw new BadRequestException({ code: 'CATEGORY_NOT_FOUND', message: 'Category not found.' });
        }
        if (nextCat.isRestricted) {
          throw new UnprocessableEntityException({
            code: 'RESTRICTED_ITEM_BLOCKED',
            message: 'Target category is restricted.',
          });
        }
        categorySlug = nextCat.slug;
      }

      const nextNameEn = input.nameEn ?? existing.nameEn;
      const nextNameKn = input.nameKn ?? existing.nameKn;
      const nextBrand = input.brand ?? existing.brand;
      const nextSynonyms =
        input.synonyms !== undefined
          ? Array.from(new Set(input.synonyms.map((s) => s.trim().toLowerCase()).filter(Boolean)))
          : existing.synonyms;

      if ((input.status ?? existing.status) !== 'BLOCKED') {
        try {
          assertNotRestrictedItem({
            name: `${nextBrand} ${nextNameEn} ${nextNameKn}`,
            categorySlug,
            tags: nextSynonyms,
          });
        } catch (error) {
          throw new UnprocessableEntityException({
            code: 'RESTRICTED_ITEM_BLOCKED',
            message:
              error instanceof RestrictedItemError ? error.message : 'Restricted product blocked.',
          });
        }
      }

      const saved = await tx.masterProduct.update({
        where: { id: existing.id },
        data: {
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.brand !== undefined ? { brand: input.brand } : {}),
          ...(input.nameEn !== undefined ? { nameEn: input.nameEn } : {}),
          ...(input.nameKn !== undefined ? { nameKn: input.nameKn } : {}),
          ...(input.synonyms !== undefined ? { synonyms: nextSynonyms } : {}),
          ...(input.unitType !== undefined ? { unitType: input.unitType } : {}),
          ...(input.packSizeLabel !== undefined ? { packSizeLabel: input.packSizeLabel } : {}),
          ...(input.mrpPaise !== undefined ? { mrpPaise: input.mrpPaise } : {}),
          ...(input.netQuantityLabel !== undefined
            ? { netQuantityLabel: input.netQuantityLabel }
            : {}),
          ...(input.countryOfOrigin !== undefined
            ? { countryOfOrigin: input.countryOfOrigin }
            : {}),
          ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
          ...(input.packer !== undefined ? { packer: input.packer } : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          storeId: null,
          actorUserId: actor.sub,
          actorType: 'ADMIN',
          action: 'ADMIN_UPDATE_MASTER_PRODUCT',
          entityType: 'MasterProduct',
          entityId: existing.id,
          beforeJson: {
            brand: existing.brand,
            nameEn: existing.nameEn,
            nameKn: existing.nameKn,
            mrpPaise: existing.mrpPaise,
            status: existing.status,
          },
          afterJson: {
            brand: saved.brand,
            nameEn: saved.nameEn,
            nameKn: saved.nameKn,
            mrpPaise: saved.mrpPaise,
            status: saved.status,
          },
        },
      });

      return saved;
    });

    appLogger.info(
      { event: 'admin_master_product_updated', adminUserId: actor.sub, productId: updated.id },
      'Admin updated master product',
    );

    return {
      product: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  async listCustomItemsForReview(query: AdminCustomItemsQuery): Promise<{
    items: AdminCustomItemView[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    return this.prisma.withSystem(async (tx) => {
      const rows = await tx.storeProduct.findMany({
        where: {
          masterProductId: null,
          reviewStatus: query.reviewStatus,
          ...(query.storeId ? { storeId: query.storeId } : {}),
        },
        include: {
          store: { select: { id: true, slug: true, name: true, city: true } },
          category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
        },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

      return {
        items: page.map((item) => ({
          ...item,
          updatedAt: item.updatedAt.toISOString(),
        })),
        nextCursor,
        hasMore,
      };
    });
  }

  async reviewCustomItem(
    actor: AccessTokenPayload,
    storeProductId: string,
    input: AdminReviewCustomItemInput,
  ) {
    this.assertUuid(storeProductId, 'INVALID_STORE_PRODUCT_ID');

    const result = await this.prisma.withSystem(async (tx) => {
      const existing = await tx.storeProduct.findUnique({
        where: { id: storeProductId },
        include: {
          store: { select: { id: true, vertical: true } },
          category: { select: { id: true, slug: true, isRestricted: true } },
        },
      });

      if (!existing || existing.masterProductId !== null) {
        throw new NotFoundException({
          code: 'CUSTOM_ITEM_NOT_FOUND',
          message: 'Custom store item not found.',
        });
      }

      if (input.decision !== 'REJECT') {
        if (existing.category.isRestricted) {
          throw new UnprocessableEntityException({
            code: 'RESTRICTED_ITEM_BLOCKED',
            message: 'Item belongs to a restricted category.',
          });
        }
        try {
          assertNotRestrictedItem({
            name: `${input.brand ?? ''} ${input.nameEn ?? existing.customNameEn ?? ''} ${input.nameKn ?? existing.customNameKn ?? ''}`,
            categorySlug: existing.category.slug,
            tags: input.synonyms ?? [],
          });
        } catch (error) {
          throw new UnprocessableEntityException({
            code: 'RESTRICTED_ITEM_BLOCKED',
            message:
              error instanceof RestrictedItemError ? error.message : 'Restricted product blocked.',
          });
        }
      }

      let promotedMasterId: string | null = null;
      let nextReviewStatus: 'APPROVED' | 'REJECTED' = 'APPROVED';
      let nextInStock = existing.inStock;

      if (input.decision === 'REJECT') {
        nextReviewStatus = 'REJECTED';
        nextInStock = false;
      } else if (input.decision === 'PROMOTE_TO_MASTER') {
        const master = await tx.masterProduct.create({
          data: {
            categoryId: existing.categoryId,
            vertical: existing.store.vertical,
            brand: input.brand ?? 'Local Store',
            nameEn: input.nameEn ?? existing.customNameEn ?? 'Store Item',
            nameKn: input.nameKn ?? existing.customNameKn ?? existing.customNameEn ?? 'Store Item',
            synonyms: Array.from(
              new Set((input.synonyms ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean)),
            ),
            unitType: existing.unitType,
            packSizeLabel: input.packSizeLabel ?? '1 unit',
            mrpPaise: existing.mrpPaise,
            netQuantityLabel: input.netQuantityLabel ?? input.packSizeLabel ?? '1 unit',
            countryOfOrigin: input.countryOfOrigin ?? 'India',
            imageUrl: existing.customImageUrl,
            isRestricted: false,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        promotedMasterId = master.id;
      }

      const saved = await tx.storeProduct.update({
        where: { id: existing.id },
        data: {
          reviewStatus: nextReviewStatus,
          inStock: nextInStock,
          ...(promotedMasterId ? { masterProductId: promotedMasterId } : {}),
        },
        select: {
          id: true,
          storeId: true,
          masterProductId: true,
          reviewStatus: true,
          inStock: true,
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          storeId: existing.storeId,
          actorUserId: actor.sub,
          actorType: 'ADMIN',
          action: 'ADMIN_REVIEW_CUSTOM_ITEM',
          entityType: 'StoreProduct',
          entityId: existing.id,
          beforeJson: {
            reviewStatus: existing.reviewStatus,
            inStock: existing.inStock,
            masterProductId: existing.masterProductId,
          },
          afterJson: {
            decision: input.decision,
            reviewStatus: saved.reviewStatus,
            inStock: saved.inStock,
            masterProductId: saved.masterProductId,
            ...(input.reason ? { reason: input.reason } : {}),
          },
        },
      });

      return saved;
    });

    appLogger.info(
      {
        event: 'admin_custom_item_reviewed',
        adminUserId: actor.sub,
        storeProductId: result.id,
        decision: input.decision,
      },
      'Admin reviewed custom catalog item',
    );

    return {
      item: {
        ...result,
        updatedAt: result.updatedAt.toISOString(),
      },
    };
  }

  async listFeatureFlags(): Promise<{ flags: AdminFeatureFlagView[] }> {
    const flags = await this.prisma.withSystem((tx) =>
      tx.featureFlag.findMany({
        include: { overrides: { orderBy: [{ scopeType: 'asc' }, { scopeId: 'asc' }] } },
        orderBy: { key: 'asc' },
      }),
    );

    return {
      flags: flags.map((flag) => ({
        ...flag,
        updatedAt: flag.updatedAt.toISOString(),
        overrides: flag.overrides.map((o) => ({
          ...o,
          updatedAt: o.updatedAt.toISOString(),
        })),
      })),
    };
  }

  async getFeatureFlag(key: string): Promise<{ flag: AdminFeatureFlagView }> {
    const normalizedKey = key.trim();
    const flag = await this.prisma.withSystem((tx) =>
      tx.featureFlag.findUnique({
        where: { key: normalizedKey },
        include: { overrides: { orderBy: [{ scopeType: 'asc' }, { scopeId: 'asc' }] } },
      }),
    );

    if (!flag) {
      throw new NotFoundException({
        code: 'FEATURE_FLAG_NOT_FOUND',
        message: `Feature flag '${normalizedKey}' not found.`,
      });
    }

    return {
      flag: {
        ...flag,
        updatedAt: flag.updatedAt.toISOString(),
        overrides: flag.overrides.map((o) => ({
          ...o,
          updatedAt: o.updatedAt.toISOString(),
        })),
      },
    };
  }

  async updateFeatureFlag(
    actor: AccessTokenPayload,
    rawKey: string,
    input: UpdateFeatureFlagInput,
  ): Promise<{ flag: AdminFeatureFlagView }> {
    const key = rawKey.trim();
    if (key.length === 0) {
      throw new BadRequestException({ code: 'INVALID_FLAG_KEY', message: 'Flag key is required.' });
    }

    if (
      input.defaultValue === undefined &&
      input.killSwitch === undefined &&
      input.override === undefined &&
      input.removeOverride === undefined
    ) {
      throw new BadRequestException({
        code: 'EMPTY_FLAG_UPDATE',
        message: 'Provide at least one flag field or override change.',
      });
    }

    if (key === 'order_escalation_config') {
      if (input.defaultValue !== undefined) {
        const parsed = EscalationConfigSchema.safeParse(input.defaultValue);
        if (!parsed.success) {
          throw new BadRequestException({
            code: 'INVALID_ESCALATION_CONFIG',
            message: 'order_escalation_config must contain a valid 5-step stepsSec tuple.',
          });
        }
      }
      if (input.override !== undefined) {
        const parsed = EscalationConfigSchema.safeParse(input.override.value);
        if (!parsed.success) {
          throw new BadRequestException({
            code: 'INVALID_ESCALATION_CONFIG',
            message: 'order_escalation_config override must contain a valid 5-step stepsSec tuple.',
          });
        }
      }
    }

    if (input.override?.scopeType === 'STORE') {
      this.assertUuid(input.override.scopeId.trim(), 'INVALID_STORE_ID');
    }
    if (input.removeOverride?.scopeType === 'STORE') {
      this.assertUuid(input.removeOverride.scopeId.trim(), 'INVALID_STORE_ID');
    }

    const normalizedOverrideScopeId = input.override
      ? normalizeFlagScopeId(input.override.scopeType, input.override.scopeId)
      : null;
    const normalizedRemoveScopeId = input.removeOverride
      ? normalizeFlagScopeId(input.removeOverride.scopeType, input.removeOverride.scopeId)
      : null;

    const updated = await this.prisma.withSystem(async (tx) => {
      const existing = await tx.featureFlag.findUnique({
        where: { key },
        include: { overrides: true },
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'FEATURE_FLAG_NOT_FOUND',
          message: `Feature flag '${key}' not found.`,
        });
      }

      if (input.defaultValue !== undefined || input.killSwitch !== undefined) {
        await tx.featureFlag.update({
          where: { id: existing.id },
          data: {
            ...(input.defaultValue !== undefined
              ? { defaultValue: toJsonValue(input.defaultValue) }
              : {}),
            ...(input.killSwitch !== undefined ? { killSwitch: input.killSwitch } : {}),
          },
        });
      }

      if (input.override && normalizedOverrideScopeId) {
        if (input.override.scopeType === 'CITY') {
          // Remove any legacy mixed-case duplicates for the same city before upserting canonical lowercase key.
          await tx.featureFlagOverride.deleteMany({
            where: {
              flagId: existing.id,
              scopeType: 'CITY',
              scopeId: { equals: normalizedOverrideScopeId, mode: 'insensitive' },
              NOT: { scopeId: normalizedOverrideScopeId },
            },
          });
        }

        await tx.featureFlagOverride.upsert({
          where: {
            flagId_scopeType_scopeId: {
              flagId: existing.id,
              scopeType: input.override.scopeType,
              scopeId: normalizedOverrideScopeId,
            },
          },
          update: {
            value: toJsonValue(input.override.value),
          },
          create: {
            flagId: existing.id,
            scopeType: input.override.scopeType,
            scopeId: normalizedOverrideScopeId,
            value: toJsonValue(input.override.value),
          },
        });
      }

      if (input.removeOverride && normalizedRemoveScopeId) {
        await tx.featureFlagOverride.deleteMany({
          where: {
            flagId: existing.id,
            scopeType: input.removeOverride.scopeType,
            scopeId:
              input.removeOverride.scopeType === 'CITY'
                ? { equals: normalizedRemoveScopeId, mode: 'insensitive' }
                : normalizedRemoveScopeId,
          },
        });
      }

      const refreshed = await tx.featureFlag.findUnique({
        where: { id: existing.id },
        include: { overrides: { orderBy: [{ scopeType: 'asc' }, { scopeId: 'asc' }] } },
      });

      const auditStoreId =
        input.override?.scopeType === 'STORE' && normalizedOverrideScopeId
          ? normalizedOverrideScopeId
          : input.removeOverride?.scopeType === 'STORE' && normalizedRemoveScopeId
            ? normalizedRemoveScopeId
            : null;

      await tx.auditLog.create({
        data: {
          storeId: auditStoreId,
          actorUserId: actor.sub,
          actorType: 'ADMIN',
          action: 'ADMIN_UPDATE_FEATURE_FLAG',
          entityType: 'FeatureFlag',
          entityId: existing.id,
          beforeJson: toJsonValue({
            key: existing.key,
            defaultValue: existing.defaultValue,
            killSwitch: existing.killSwitch,
            overrides: existing.overrides.map((o) => ({
              scopeType: o.scopeType,
              scopeId: o.scopeId,
              value: o.value,
            })),
          }),
          afterJson: toJsonValue({
            key: refreshed?.key ?? existing.key,
            defaultValue: refreshed?.defaultValue ?? existing.defaultValue,
            killSwitch: refreshed?.killSwitch ?? existing.killSwitch,
            overrides: (refreshed?.overrides ?? []).map((o) => ({
              scopeType: o.scopeType,
              scopeId: o.scopeId,
              value: o.value,
            })),
          }),
        },
      });

      return { refreshed: refreshed! };
    });

    // Invalidate Valkey feature-flag cache immediately after commit and broadcast effective flags.
    const hasGlobalChange = input.defaultValue !== undefined || input.killSwitch !== undefined;
    const touchedStoreIds = new Set<string>();
    const touchedCities = new Set<string>();

    if (input.override && normalizedOverrideScopeId) {
      if (input.override.scopeType === 'STORE') {
        touchedStoreIds.add(normalizedOverrideScopeId);
      } else {
        touchedCities.add(normalizedOverrideScopeId);
      }
    }
    if (input.removeOverride && normalizedRemoveScopeId) {
      if (input.removeOverride.scopeType === 'STORE') {
        touchedStoreIds.add(normalizedRemoveScopeId);
      } else {
        touchedCities.add(normalizedRemoveScopeId);
      }
    }

    const isSingleStoreOnlyMutation =
      !hasGlobalChange && touchedCities.size === 0 && touchedStoreIds.size === 1;

    let loggedStoreId: string | undefined;

    if (isSingleStoreOnlyMutation) {
      const [singleStoreId] = Array.from(touchedStoreIds);
      const targetStore = await this.prisma.withSystem((tx) =>
        tx.store.findUnique({
          where: { id: singleStoreId! },
          select: { id: true, city: true },
        }),
      );
      if (targetStore) {
        await this.featureFlags.invalidateCache({
          storeId: targetStore.id,
          city: targetStore.city,
        });
        loggedStoreId = targetStore.id;
        const storeFlags = await this.featureFlags.getEffectiveFlags(
          targetStore.id,
          targetStore.city,
        );
        const event: StoreFlagsUpdatedEvent = {
          storeId: targetStore.id,
          flags: storeFlags,
        };
        this.eventEmitter.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, event);
      } else {
        await this.featureFlags.invalidateCache();
        const globalFlags = await this.featureFlags.getEffectiveFlags();
        this.eventEmitter.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, {
          flags: globalFlags,
        } satisfies StoreFlagsUpdatedEvent);
      }
    } else if (!hasGlobalChange && (touchedCities.size > 0 || touchedStoreIds.size > 1)) {
      await this.featureFlags.invalidateCache();

      const cityFilters: Prisma.StoreWhereInput[] = Array.from(touchedCities).map((city) => ({
        city: { equals: city, mode: 'insensitive' },
      }));
      const storeFilter: Prisma.StoreWhereInput[] =
        touchedStoreIds.size > 0 ? [{ id: { in: Array.from(touchedStoreIds) } }] : [];

      const affectedStores = await this.prisma.withSystem((tx) =>
        tx.store.findMany({
          where: { OR: [...cityFilters, ...storeFilter] },
          select: { id: true, city: true },
        }),
      );

      for (const store of affectedStores) {
        const effectiveFlags = await this.featureFlags.getEffectiveFlags(store.id, store.city);
        const event: StoreFlagsUpdatedEvent = {
          storeId: store.id,
          flags: effectiveFlags,
        };
        this.eventEmitter.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, event);
      }
    } else {
      await this.featureFlags.invalidateCache();
      const globalFlags = await this.featureFlags.getEffectiveFlags();
      this.eventEmitter.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, {
        flags: globalFlags,
      } satisfies StoreFlagsUpdatedEvent);

      if (touchedStoreIds.size > 0) {
        const affectedStores = await this.prisma.withSystem((tx) =>
          tx.store.findMany({
            where: { id: { in: Array.from(touchedStoreIds) } },
            select: { id: true, city: true },
          }),
        );
        for (const store of affectedStores) {
          const effectiveFlags = await this.featureFlags.getEffectiveFlags(store.id, store.city);
          this.eventEmitter.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, {
            storeId: store.id,
            flags: effectiveFlags,
          } satisfies StoreFlagsUpdatedEvent);
        }
      }
    }

    appLogger.info(
      {
        event: 'admin_feature_flag_updated',
        adminUserId: actor.sub,
        flagKey: key,
        ...(loggedStoreId ? { storeId: loggedStoreId } : {}),
      },
      'Admin updated feature flag and broadcast update',
    );

    return {
      flag: {
        ...updated.refreshed,
        updatedAt: updated.refreshed.updatedAt.toISOString(),
        overrides: updated.refreshed.overrides.map((o) => ({
          ...o,
          updatedAt: o.updatedAt.toISOString(),
        })),
      },
    };
  }

  async monitorOrders(query: AdminOrdersMonitorQuery, nowUtc: Date = new Date()) {
    if (query.onlyStuck && query.status && query.status !== 'PLACED') {
      return {
        orders: [],
        stuckPlacedCount: 0,
        totalCount: 0,
      };
    }

    const stuckCutoff = new Date(nowUtc.getTime() - STUCK_PLACED_THRESHOLD_SECONDS * 1000);

    const rows = await this.prisma.withSystem((tx) =>
      tx.order.findMany({
        where: {
          ...(query.onlyStuck
            ? { status: 'PLACED', placedAt: { lt: stuckCutoff } }
            : query.status
              ? { status: query.status }
              : {}),
          ...(query.storeId ? { storeId: query.storeId } : {}),
        },
        include: {
          store: { select: { id: true, slug: true, name: true, city: true } },
          customer: { select: { id: true, name: true, phone: true } },
          _count: { select: { items: true } },
        },
        orderBy: query.onlyStuck
          ? [{ placedAt: 'asc' }, { id: 'asc' }]
          : [{ placedAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
      }),
    );

    const mapped = rows
      .map((order) => {
        const placedAgeMs = Math.max(0, nowUtc.getTime() - order.placedAt.getTime());
        const placedAgeSeconds = Math.floor(placedAgeMs / 1000);
        const isStuckPlaced =
          order.status === 'PLACED' && placedAgeMs > STUCK_PLACED_THRESHOLD_SECONDS * 1000;

        return {
          id: order.id,
          orderNumber: order.orderNumber,
          storeId: order.storeId,
          store: order.store,
          status: order.status,
          fulfillmentType: order.fulfillmentType,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          totalPaise: order.totalPaise,
          itemCount: order._count.items,
          placedAt: order.placedAt.toISOString(),
          acceptedAt: order.acceptedAt?.toISOString() ?? null,
          completedAt: order.completedAt?.toISOString() ?? null,
          placedAgeSeconds,
          isStuckPlaced,
          customer: {
            id: order.customer.id,
            name: order.customer.name,
            phoneMasked: maskPhone(order.customer.phone),
          },
        };
      })
      .filter((entry) => (!query.onlyStuck ? true : entry.isStuckPlaced));

    mapped.sort((a, b) => {
      if (a.isStuckPlaced !== b.isStuckPlaced) {
        return a.isStuckPlaced ? -1 : 1;
      }
      if (a.isStuckPlaced && b.isStuckPlaced) {
        return a.placedAt.localeCompare(b.placedAt);
      }
      return b.placedAt.localeCompare(a.placedAt);
    });

    const stuckPlacedCount = mapped.filter((o) => o.isStuckPlaced).length;
    return {
      orders: mapped,
      stuckPlacedCount,
      totalCount: mapped.length,
    };
  }

  async listAuditLogs(query: AdminAuditLogsQuery): Promise<{
    logs: AdminAuditLogView[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    return this.prisma.withSystem(async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: {
          ...(query.storeId ? { storeId: query.storeId } : {}),
          ...(query.actorType ? { actorType: query.actorType } : {}),
          ...(query.action ? { action: query.action } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

      return {
        logs: page.map((log) => ({
          ...log,
          createdAt: log.createdAt.toISOString(),
        })),
        nextCursor,
        hasMore,
      };
    });
  }
}
