import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@paramkirana/db';
import {
  assertNotRestrictedItem,
  type BulkAddCatalogSchema,
  type CreateCustomItemSchema,
  type OwnerCatalogItemsQuerySchema,
  type OwnerMasterCatalogQuerySchema,
  RestrictedItemError,
  type UpdateStoreProductSchema,
} from '@paramkirana/shared';
import { type z } from 'zod';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import {
  buildPriceWarnings,
  computeDiscountedPricePaise,
  type PriceWarningCode,
  resolveWeightStepsForUnitType,
} from './catalog-pricing.util';

export type OwnerMasterCatalogQuery = z.infer<typeof OwnerMasterCatalogQuerySchema>;
export type OwnerCatalogItemsQuery = z.infer<typeof OwnerCatalogItemsQuerySchema>;
export type BulkAddCatalogInput = z.infer<typeof BulkAddCatalogSchema>;
export type UpdateStoreProductInput = z.infer<typeof UpdateStoreProductSchema>;
export type CreateCustomItemInput = z.infer<typeof CreateCustomItemSchema>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class OwnerCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listMasterCatalog(user: AccessTokenPayload, query: OwnerMasterCatalogQuery) {
    const storeId = this.requireStoreId(user);
    const take = query.limit + 1;

    return this.prisma.withStore(storeId, async (tx) => {
      const where: Prisma.MasterProductWhereInput = {
        status: 'ACTIVE',
        isRestricted: false,
      };

      if (query.categoryId) {
        where.categoryId = query.categoryId;
      }

      if (query.q) {
        const q = query.q.trim();
        const qLower = q.toLowerCase();
        where.OR = [
          { nameEn: { contains: q, mode: 'insensitive' } },
          { nameKn: { contains: q, mode: 'insensitive' } },
          { brand: { contains: q, mode: 'insensitive' } },
          { packSizeLabel: { contains: q, mode: 'insensitive' } },
          { synonyms: { has: qLower } },
          { barcodes: { has: q } },
        ];
      }

      const products = await tx.masterProduct.findMany({
        where,
        include: {
          category: {
            select: { id: true, slug: true, nameEn: true, nameKn: true },
          },
        },
        orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
        take,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = products.length > query.limit;
      const pageItems = hasMore ? products.slice(0, query.limit) : products;
      const nextCursor = hasMore ? (pageItems[pageItems.length - 1]?.id ?? null) : null;

      const masterIds = pageItems.map((p) => p.id);
      const existingStoreItems =
        masterIds.length > 0
          ? await tx.storeProduct.findMany({
              where: {
                storeId,
                masterProductId: { in: masterIds },
              },
              select: { id: true, masterProductId: true, pricePaise: true, inStock: true },
            })
          : [];

      const existingByMasterId = new Map(
        existingStoreItems
          .filter((item): item is typeof item & { masterProductId: string } =>
            Boolean(item.masterProductId),
          )
          .map((item) => [item.masterProductId, item]),
      );

      return {
        items: pageItems.map((product) => {
          const existing = existingByMasterId.get(product.id);
          return {
            ...product,
            alreadyAdded: Boolean(existing),
            storeProductId: existing?.id ?? null,
            storePricePaise: existing?.pricePaise ?? null,
            storeInStock: existing?.inStock ?? null,
          };
        }),
        nextCursor,
      };
    });
  }

  async bulkAddFromMaster(user: AccessTokenPayload, input: BulkAddCatalogInput) {
    const storeId = this.requireStoreId(user);

    // Deduplicate requested items by masterProductId (last entry wins)
    const itemByMasterId = new Map<string, { masterProductId: string; pricePaise?: number }>();
    for (const item of input.items) {
      itemByMasterId.set(item.masterProductId, item);
    }
    const requestedIds = Array.from(itemByMasterId.keys());

    return this.prisma.withStore(storeId, async (tx) => {
      const masterProducts = await tx.masterProduct.findMany({
        where: { id: { in: requestedIds } },
        include: {
          category: { select: { id: true, slug: true, isRestricted: true } },
        },
      });

      const masterById = new Map(masterProducts.map((mp) => [mp.id, mp]));

      for (const id of requestedIds) {
        const mp = masterById.get(id);
        if (!mp || mp.status !== 'ACTIVE') {
          throw new BadRequestException({
            code: 'MASTER_PRODUCT_NOT_FOUND',
            message: `Master product '${id}' does not exist or is inactive.`,
          });
        }
        if (mp.isRestricted || mp.category.isRestricted) {
          throw new UnprocessableEntityException({
            code: 'RESTRICTED_ITEM_BLOCKED',
            message: `Product '${mp.nameEn}' is blocked by platform policy.`,
          });
        }
        try {
          assertNotRestrictedItem({
            name: mp.nameEn,
            categorySlug: mp.category.slug,
            tags: mp.synonyms,
          });
        } catch (err) {
          if (err instanceof RestrictedItemError) {
            throw new UnprocessableEntityException({
              code: err.code,
              message: err.message,
            });
          }
          throw err;
        }
      }

      const existing = await tx.storeProduct.findMany({
        where: {
          storeId,
          masterProductId: { in: requestedIds },
        },
        select: { masterProductId: true },
      });
      const existingMasterIds = new Set(
        existing
          .map((row) => row.masterProductId)
          .filter((id): id is string => typeof id === 'string'),
      );

      const createdItems = [];
      const warnings: Array<{ storeProductId: string; codes: PriceWarningCode[] }> = [];

      for (const id of requestedIds) {
        if (existingMasterIds.has(id)) {
          continue;
        }
        const mp = masterById.get(id);
        if (!mp) {
          continue;
        }
        const requested = itemByMasterId.get(id);
        const pricePaise =
          requested?.pricePaise ??
          computeDiscountedPricePaise(mp.mrpPaise, input.defaultDiscountPercent);

        if (pricePaise <= 0) {
          throw new BadRequestException({
            code: 'INVALID_PRICE',
            message: 'Item price must be greater than zero.',
          });
        }

        const created = await tx.storeProduct.create({
          data: {
            storeId,
            masterProductId: mp.id,
            categoryId: mp.categoryId,
            pricePaise,
            mrpPaise: mp.mrpPaise,
            unitType: mp.unitType,
            weightStepsGrams: resolveWeightStepsForUnitType(mp.unitType),
            inStock: true,
            reviewStatus: 'APPROVED',
          },
          include: {
            masterProduct: true,
            category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
          },
        });

        createdItems.push(created);

        const itemWarnings = buildPriceWarnings(pricePaise, mp.mrpPaise);
        if (itemWarnings.length > 0) {
          warnings.push({ storeProductId: created.id, codes: itemWarnings });
        }
      }

      if (createdItems.length > 0) {
        await tx.auditLog.create({
          data: {
            storeId,
            actorUserId: user.sub,
            actorType: 'OWNER',
            action: 'CATALOG_BULK_ADD',
            entityType: 'StoreProduct',
            entityId: storeId,
            afterJson: {
              addedCount: createdItems.length,
              skippedCount: existingMasterIds.size,
              defaultDiscountPercent: input.defaultDiscountPercent,
            },
          },
        });
      }

      appLogger.info(
        {
          event: 'owner_catalog_bulk_added',
          storeId,
          addedCount: createdItems.length,
          skippedCount: existingMasterIds.size,
        },
        'Owner bulk-added master products to store catalog',
      );

      return {
        addedCount: createdItems.length,
        skippedCount: existingMasterIds.size,
        items: createdItems,
        warnings,
      };
    });
  }

  async listStoreItems(user: AccessTokenPayload, query: OwnerCatalogItemsQuery) {
    const storeId = this.requireStoreId(user);
    const take = query.limit + 1;
    const isDeltaSync = Boolean(query.updatedSince);

    return this.prisma.withStore(storeId, async (tx) => {
      const serverTime = new Date().toISOString();
      const where: Prisma.StoreProductWhereInput = { storeId };

      if (query.categoryId) {
        where.categoryId = query.categoryId;
      }
      if (query.inStock !== undefined) {
        where.inStock = query.inStock;
      }
      if (query.updatedSince) {
        where.updatedAt = { gt: new Date(query.updatedSince) };
      }
      if (query.q) {
        const q = query.q.trim();
        const qLower = q.toLowerCase();
        where.OR = [
          { customNameEn: { contains: q, mode: 'insensitive' } },
          { customNameKn: { contains: q, mode: 'insensitive' } },
          { masterProduct: { nameEn: { contains: q, mode: 'insensitive' } } },
          { masterProduct: { nameKn: { contains: q, mode: 'insensitive' } } },
          { masterProduct: { brand: { contains: q, mode: 'insensitive' } } },
          { masterProduct: { synonyms: { has: qLower } } },
        ];
      }

      const items = await tx.storeProduct.findMany({
        where,
        include: {
          masterProduct: true,
          category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
        },
        orderBy: isDeltaSync
          ? [{ updatedAt: 'asc' }, { id: 'asc' }]
          : [{ updatedAt: 'desc' }, { id: 'desc' }],
        take,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = items.length > query.limit;
      const pageItems = hasMore ? items.slice(0, query.limit) : items;
      const nextCursor = hasMore ? (pageItems[pageItems.length - 1]?.id ?? null) : null;

      return {
        items: pageItems,
        nextCursor,
        serverTime,
      };
    });
  }

  async updateStoreItem(
    user: AccessTokenPayload,
    storeProductId: string,
    input: UpdateStoreProductInput,
  ) {
    const storeId = this.requireStoreId(user);
    if (!UUID_REGEX.test(storeProductId)) {
      throw new BadRequestException({
        code: 'INVALID_STORE_PRODUCT_ID',
        message: 'storeProductId must be a valid UUID.',
      });
    }
    if (input.pricePaise !== undefined && input.pricePaise <= 0) {
      throw new BadRequestException({
        code: 'INVALID_PRICE',
        message: 'Price must be greater than zero.',
      });
    }

    return this.prisma.withStore(storeId, async (tx) => {
      const existing = await tx.storeProduct.findFirst({
        where: { id: storeProductId, storeId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'STORE_PRODUCT_NOT_FOUND',
          message: 'Store product not found.',
        });
      }

      const updateData: Prisma.StoreProductUpdateInput = {};
      if (input.pricePaise !== undefined) updateData.pricePaise = input.pricePaise;
      if (input.inStock !== undefined) updateData.inStock = input.inStock;
      if (input.isFeatured !== undefined) updateData.isFeatured = input.isFeatured;
      if (input.weightStepsGrams !== undefined) {
        updateData.weightStepsGrams = resolveWeightStepsForUnitType(
          existing.unitType,
          input.weightStepsGrams,
        );
      }
      if (input.attributesJson !== undefined) {
        updateData.attributesJson = input.attributesJson as Prisma.InputJsonValue;
      }

      const updated = await tx.storeProduct.update({
        where: { id: existing.id },
        data: updateData,
        include: {
          masterProduct: true,
          category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
        },
      });

      const warnings = buildPriceWarnings(updated.pricePaise, updated.mrpPaise);

      await tx.auditLog.create({
        data: {
          storeId,
          actorUserId: user.sub,
          actorType: 'OWNER',
          action: 'STORE_PRODUCT_UPDATED',
          entityType: 'StoreProduct',
          entityId: updated.id,
          beforeJson: {
            pricePaise: existing.pricePaise,
            inStock: existing.inStock,
            isFeatured: existing.isFeatured,
            weightStepsGrams: existing.weightStepsGrams,
          },
          afterJson: {
            pricePaise: updated.pricePaise,
            inStock: updated.inStock,
            isFeatured: updated.isFeatured,
            weightStepsGrams: updated.weightStepsGrams,
            warnings,
          },
        },
      });

      return { item: updated, warnings };
    });
  }

  async createCustomItem(user: AccessTokenPayload, input: CreateCustomItemInput) {
    const storeId = this.requireStoreId(user);

    return this.prisma.withStore(storeId, async (tx) => {
      const category = await tx.masterCategory.findUnique({
        where: { id: input.categoryId },
      });

      if (!category) {
        throw new NotFoundException({
          code: 'CATEGORY_NOT_FOUND',
          message: 'Category not found.',
        });
      }

      if (category.isRestricted) {
        throw new UnprocessableEntityException({
          code: 'RESTRICTED_ITEM_BLOCKED',
          message: `Category '${category.slug}' is blocked by platform policy.`,
        });
      }

      try {
        assertNotRestrictedItem({
          name: input.nameEn,
          categorySlug: category.slug,
          tags: input.nameKn ? [input.nameKn] : [],
        });
      } catch (err) {
        if (err instanceof RestrictedItemError) {
          throw new UnprocessableEntityException({
            code: err.code,
            message: err.message,
          });
        }
        throw err;
      }

      const mrpPaise = input.mrpPaise ?? input.pricePaise;
      const weightStepsGrams = resolveWeightStepsForUnitType(
        input.unitType,
        input.weightStepsGrams,
      );

      const created = await tx.storeProduct.create({
        data: {
          storeId,
          masterProductId: null,
          customNameEn: input.nameEn,
          customNameKn: input.nameKn ?? null,
          customImageUrl: input.imageUrl ?? null,
          categoryId: category.id,
          pricePaise: input.pricePaise,
          mrpPaise,
          unitType: input.unitType,
          weightStepsGrams,
          ...(input.attributesJson !== undefined
            ? { attributesJson: input.attributesJson as Prisma.InputJsonValue }
            : {}),
          inStock: true,
          reviewStatus: 'PENDING_REVIEW',
        },
        include: {
          category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
        },
      });

      const warnings = buildPriceWarnings(created.pricePaise, created.mrpPaise);

      await tx.auditLog.create({
        data: {
          storeId,
          actorUserId: user.sub,
          actorType: 'OWNER',
          action: 'CUSTOM_ITEM_CREATED',
          entityType: 'StoreProduct',
          entityId: created.id,
          afterJson: {
            customNameEn: created.customNameEn,
            categoryId: created.categoryId,
            pricePaise: created.pricePaise,
            mrpPaise: created.mrpPaise,
            reviewStatus: created.reviewStatus,
          },
        },
      });

      appLogger.info(
        { event: 'owner_custom_item_created', storeId, storeProductId: created.id },
        'Owner created custom catalog item pending review',
      );

      return { item: created, warnings };
    });
  }

  private requireStoreId(user: AccessTokenPayload): string {
    if (!user.storeId) {
      throw new ForbiddenException({
        code: 'STORE_NOT_ASSIGNED',
        message: 'Complete store setup before managing catalog items.',
      });
    }
    return user.storeId;
  }
}
