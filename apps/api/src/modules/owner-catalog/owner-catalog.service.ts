import {
  BadRequestException,
  ConflictException,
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

const STORE_ITEM_DETAIL_INCLUDE = {
  masterProduct: true,
  category: { select: { id: true, slug: true, nameEn: true, nameKn: true } },
} as const satisfies Prisma.StoreProductInclude;

const MASTER_PRODUCT_WITH_CATEGORY_INCLUDE = {
  category: { select: { id: true, slug: true, isRestricted: true } },
} as const satisfies Prisma.MasterProductInclude;

export type StoreItemWithMasterName = Prisma.StoreProductGetPayload<{
  include: { masterProduct: { select: { nameEn: true } } };
}>;
export type StoreItemDetail = Prisma.StoreProductGetPayload<{
  include: typeof STORE_ITEM_DETAIL_INCLUDE;
}>;
export type AddableMasterProduct = Prisma.MasterProductGetPayload<{
  include: typeof MASTER_PRODUCT_WITH_CATEGORY_INCLUDE;
}>;

export interface StoreItemPatch {
  pricePaise?: number;
  inStock?: boolean;
  isFeatured?: boolean;
  weightStepsGrams?: readonly number[];
  attributesJson?: unknown;
}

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
        include: MASTER_PRODUCT_WITH_CATEGORY_INCLUDE,
      });

      const masterById = new Map(masterProducts.map((mp) => [mp.id, mp]));

      for (const id of requestedIds) {
        this.assertMasterProductAddable(masterById.get(id), id);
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

      const rowsToCreate: Prisma.StoreProductCreateManyInput[] = [];
      const candidateMasterIds: string[] = [];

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

        rowsToCreate.push(this.buildStoreItemFromMaster(storeId, mp, pricePaise, true));
        candidateMasterIds.push(id);
      }

      let addedCount = 0;
      let createdItems: Array<
        Prisma.StoreProductGetPayload<{ include: typeof STORE_ITEM_DETAIL_INCLUDE }>
      > = [];

      if (rowsToCreate.length > 0) {
        const createResult = await tx.storeProduct.createMany({
          data: rowsToCreate,
          skipDuplicates: true,
        });
        addedCount = createResult.count;

        if (addedCount > 0) {
          const orderIndex = new Map(candidateMasterIds.map((id, idx) => [id, idx]));
          const fetched = await tx.storeProduct.findMany({
            where: {
              storeId,
              masterProductId: { in: candidateMasterIds },
            },
            include: STORE_ITEM_DETAIL_INCLUDE,
          });
          fetched.sort(
            (a, b) =>
              (orderIndex.get(a.masterProductId ?? '') ?? Number.MAX_SAFE_INTEGER) -
              (orderIndex.get(b.masterProductId ?? '') ?? Number.MAX_SAFE_INTEGER),
          );
          createdItems = fetched;
        }
      }

      const skippedCount = requestedIds.length - addedCount;
      const warnings: Array<{ storeProductId: string; codes: PriceWarningCode[] }> = [];
      for (const item of createdItems) {
        const itemWarnings = buildPriceWarnings(item.pricePaise, item.mrpPaise);
        if (itemWarnings.length > 0) {
          warnings.push({ storeProductId: item.id, codes: itemWarnings });
        }
      }

      if (addedCount > 0) {
        await tx.auditLog.create({
          data: {
            storeId,
            actorUserId: user.sub,
            actorType: 'OWNER',
            action: 'CATALOG_BULK_ADD',
            entityType: 'StoreProduct',
            entityId: storeId,
            afterJson: {
              addedCount,
              skippedCount,
              defaultDiscountPercent: input.defaultDiscountPercent,
            },
          },
        });
      }

      appLogger.info(
        {
          event: 'owner_catalog_bulk_added',
          storeId,
          addedCount,
          skippedCount,
        },
        'Owner bulk-added master products to store catalog',
      );

      return {
        addedCount,
        skippedCount,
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
      const existing = await this.findStoreItemInTx(tx, storeId, storeProductId);
      const updated = await this.applyStoreItemPatchInTx(tx, existing, input);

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

  /*
   * Transaction-level building blocks. They run inside a caller-owned
   * `withStore` transaction and do not write audit rows, so both the owner
   * endpoints above and the AI agent gateway share the same catalog rules.
   */

  async findStoreItemInTx(
    tx: Prisma.TransactionClient,
    storeId: string,
    storeProductId: string,
  ): Promise<StoreItemWithMasterName> {
    const existing = await tx.storeProduct.findFirst({
      where: { id: storeProductId, storeId },
      include: { masterProduct: { select: { nameEn: true } } },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'STORE_PRODUCT_NOT_FOUND',
        message: 'Store product not found.',
      });
    }
    return existing;
  }

  async applyStoreItemPatchInTx(
    tx: Prisma.TransactionClient,
    existing: { id: string; unitType: string },
    patch: StoreItemPatch,
  ): Promise<StoreItemDetail> {
    if (patch.pricePaise !== undefined && patch.pricePaise <= 0) {
      throw new BadRequestException({
        code: 'INVALID_PRICE',
        message: 'Price must be greater than zero.',
      });
    }

    const updateData: Prisma.StoreProductUpdateInput = {};
    if (patch.pricePaise !== undefined) updateData.pricePaise = patch.pricePaise;
    if (patch.inStock !== undefined) updateData.inStock = patch.inStock;
    if (patch.isFeatured !== undefined) updateData.isFeatured = patch.isFeatured;
    if (patch.weightStepsGrams !== undefined) {
      updateData.weightStepsGrams = resolveWeightStepsForUnitType(
        existing.unitType,
        patch.weightStepsGrams,
      );
    }
    if (patch.attributesJson !== undefined) {
      updateData.attributesJson = patch.attributesJson as Prisma.InputJsonValue;
    }

    return tx.storeProduct.update({
      where: { id: existing.id },
      data: updateData,
      include: STORE_ITEM_DETAIL_INCLUDE,
    });
  }

  async listCategoryItemsInTx(
    tx: Prisma.TransactionClient,
    storeId: string,
    categoryId: string,
    take: number,
  ): Promise<StoreItemWithMasterName[]> {
    return tx.storeProduct.findMany({
      where: { storeId, categoryId },
      include: { masterProduct: { select: { nameEn: true } } },
      orderBy: { id: 'asc' },
      take,
    });
  }

  async setStockForItemsInTx(
    tx: Prisma.TransactionClient,
    storeId: string,
    storeProductIds: readonly string[],
    inStock: boolean,
  ): Promise<{ before: Array<{ id: string; inStock: boolean }> }> {
    const uniqueIds = Array.from(new Set(storeProductIds));
    const before = await tx.storeProduct.findMany({
      where: { id: { in: uniqueIds }, storeId },
      select: { id: true, inStock: true },
    });

    if (before.length !== uniqueIds.length) {
      throw new NotFoundException({
        code: 'STORE_PRODUCT_NOT_FOUND',
        message: 'One or more store products were not found.',
      });
    }

    await tx.storeProduct.updateMany({
      where: { id: { in: uniqueIds }, storeId },
      data: { inStock },
    });

    return { before };
  }

  async loadAddableMasterProductInTx(
    tx: Prisma.TransactionClient,
    masterProductId: string,
  ): Promise<AddableMasterProduct> {
    const master = await tx.masterProduct.findUnique({
      where: { id: masterProductId },
      include: MASTER_PRODUCT_WITH_CATEGORY_INCLUDE,
    });
    this.assertMasterProductAddable(master, masterProductId);
    return master;
  }

  async createStoreItemFromMasterInTx(
    tx: Prisma.TransactionClient,
    storeId: string,
    master: AddableMasterProduct,
    options: { pricePaise: number; inStock: boolean },
  ): Promise<StoreItemDetail> {
    if (options.pricePaise <= 0) {
      throw new BadRequestException({
        code: 'INVALID_PRICE',
        message: 'Item price must be greater than zero.',
      });
    }

    const existing = await tx.storeProduct.findFirst({
      where: { storeId, masterProductId: master.id },
      select: { id: true },
    });
    if (existing) {
      throw this.itemAlreadyInCatalog(master.nameEn, existing.id);
    }

    try {
      return await tx.storeProduct.create({
        data: this.buildStoreItemFromMaster(storeId, master, options.pricePaise, options.inStock),
        include: STORE_ITEM_DETAIL_INCLUDE,
      });
    } catch (err) {
      // A concurrent request added the same product between our check and insert.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw this.itemAlreadyInCatalog(master.nameEn);
      }
      throw err;
    }
  }

  private assertMasterProductAddable(
    master: AddableMasterProduct | null | undefined,
    masterProductId: string,
  ): asserts master is AddableMasterProduct {
    if (!master || master.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'MASTER_PRODUCT_NOT_FOUND',
        message: `Master product '${masterProductId}' does not exist or is inactive.`,
      });
    }
    if (master.isRestricted || master.category.isRestricted) {
      throw new UnprocessableEntityException({
        code: 'RESTRICTED_ITEM_BLOCKED',
        message: `Product '${master.nameEn}' is blocked by platform policy.`,
      });
    }
    try {
      assertNotRestrictedItem({
        name: master.nameEn,
        categorySlug: master.category.slug,
        tags: master.synonyms,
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

  private buildStoreItemFromMaster(
    storeId: string,
    master: AddableMasterProduct,
    pricePaise: number,
    inStock: boolean,
  ): Prisma.StoreProductCreateManyInput {
    return {
      storeId,
      masterProductId: master.id,
      categoryId: master.categoryId,
      pricePaise,
      mrpPaise: master.mrpPaise,
      unitType: master.unitType,
      weightStepsGrams: resolveWeightStepsForUnitType(master.unitType),
      inStock,
      reviewStatus: 'APPROVED',
    };
  }

  private itemAlreadyInCatalog(productName: string, storeProductId?: string): ConflictException {
    return new ConflictException({
      code: 'ITEM_ALREADY_IN_CATALOG',
      ...(storeProductId ? { storeProductId } : {}),
      message: `Product '${productName}' is already in your store catalog.`,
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
