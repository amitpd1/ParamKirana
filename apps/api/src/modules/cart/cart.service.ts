import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@paramkirana/db';
import type { FulfillmentType, UnitType, UpsertCartInput } from '@paramkirana/shared';
import { PrismaService } from '../../common/prisma.service';
import {
  type CartTotalsSummary,
  computeCartTotals,
  resolveCartLineUnitPricePaise,
} from './cart-pricing.util';

const MAX_SLUG_LENGTH = 100;

const CART_PRODUCT_INCLUDE = {
  masterProduct: {
    select: {
      nameEn: true,
      nameKn: true,
      imageUrl: true,
      packSizeLabel: true,
      netQuantityLabel: true,
      status: true,
      isRestricted: true,
    },
  },
  category: {
    select: {
      isRestricted: true,
    },
  },
} as const satisfies Prisma.StoreProductInclude;

type CartProductRow = Prisma.StoreProductGetPayload<{ include: typeof CART_PRODUCT_INCLUDE }>;

export interface ValidatedCartLine {
  storeProductId: string;
  nameEn: string;
  nameKn: string | null;
  imageUrl: string | null;
  unitType: UnitType;
  packSizeLabel: string | null;
  netQuantityLabel: string | null;
  unitPricePaise: number;
  mrpPaise: number;
  quantity: number;
  selectedWeightGrams: number | null;
  lineTotalPaise: number;
}

export interface ValidatedCartResponse extends CartTotalsSummary {
  storeId: string;
  storeSlug: string;
  fulfillmentType: FulfillmentType;
  items: ValidatedCartLine[];
}

export interface CartActorContext {
  userId?: string;
  sessionToken?: string;
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async validateAndUpsertCart(
    rawSlug: string,
    input: UpsertCartInput,
    actor?: CartActorContext,
  ): Promise<ValidatedCartResponse> {
    const slug = rawSlug.trim().toLowerCase();
    if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const store = await this.prisma.withSystem((tx) =>
      tx.store.findUnique({
        where: { slug },
        select: {
          id: true,
          slug: true,
          status: true,
          supportsPickup: true,
          supportsDelivery: true,
          minOrderPaise: true,
          deliveryFeePaise: true,
          freeDeliveryAbovePaise: true,
        },
      }),
    );

    if (!store || store.status !== 'LIVE') {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    if (input.fulfillmentType === 'DELIVERY' && !store.supportsDelivery) {
      throw new BadRequestException({
        code: 'FULFILLMENT_NOT_SUPPORTED',
        message: 'This store currently does not support delivery.',
      });
    }
    if (input.fulfillmentType === 'PICKUP' && !store.supportsPickup) {
      throw new BadRequestException({
        code: 'FULFILLMENT_NOT_SUPPORTED',
        message: 'This store currently does not support pickup.',
      });
    }

    // Merge identical (storeProductId, selectedWeightGrams) lines so cart quantities stay clean.
    const mergedInputs = new Map<
      string,
      { storeProductId: string; quantity: number; selectedWeightGrams?: number }
    >();
    for (const item of input.items) {
      const key = `${item.storeProductId}:${item.selectedWeightGrams ?? 'unit'}`;
      const existing = mergedInputs.get(key);
      if (existing) {
        existing.quantity = Math.min(99, existing.quantity + item.quantity);
      } else {
        mergedInputs.set(key, {
          storeProductId: item.storeProductId,
          quantity: item.quantity,
          ...(item.selectedWeightGrams !== undefined
            ? { selectedWeightGrams: item.selectedWeightGrams }
            : {}),
        });
      }
    }

    const normalizedItems = Array.from(mergedInputs.values());
    const uniqueProductIds = Array.from(new Set(normalizedItems.map((i) => i.storeProductId)));

    const validatedLines = await this.prisma.withStore(store.id, async (tx) => {
      const products: CartProductRow[] =
        uniqueProductIds.length > 0
          ? await tx.storeProduct.findMany({
              where: {
                storeId: store.id,
                id: { in: uniqueProductIds },
              },
              include: CART_PRODUCT_INCLUDE,
            })
          : [];

      const productById = new Map<string, CartProductRow>();
      for (const product of products) {
        productById.set(product.id, product);
      }

      const missingIds = uniqueProductIds.filter((id) => !productById.has(id));
      if (missingIds.length > 0) {
        throw new BadRequestException({
          code: 'PRODUCT_NOT_IN_STORE',
          message: 'One or more items do not belong to this store.',
          itemIds: missingIds,
        });
      }

      const unavailableIds: string[] = [];
      for (const id of uniqueProductIds) {
        const product = productById.get(id);
        if (
          !product ||
          !product.inStock ||
          product.reviewStatus !== 'APPROVED' ||
          product.category.isRestricted ||
          (product.masterProduct &&
            (product.masterProduct.status !== 'ACTIVE' || product.masterProduct.isRestricted))
        ) {
          unavailableIds.push(id);
        }
      }

      if (unavailableIds.length > 0) {
        throw new ConflictException({
          code: 'ITEM_OUT_OF_STOCK',
          message: 'One or more items are currently unavailable.',
          itemIds: unavailableIds,
        });
      }

      const lines: ValidatedCartLine[] = [];
      for (const item of normalizedItems) {
        const product = productById.get(item.storeProductId)!;
        const { unitPricePaise, weightGrams } = resolveCartLineUnitPricePaise({
          storeProductId: product.id,
          pricePaise: product.pricePaise,
          unitType: product.unitType,
          weightStepsGrams: product.weightStepsGrams,
          selectedWeightGrams: item.selectedWeightGrams,
        });

        const lineTotalPaise = unitPricePaise * item.quantity;
        lines.push({
          storeProductId: product.id,
          nameEn: product.customNameEn ?? product.masterProduct?.nameEn ?? 'Unnamed item',
          nameKn: product.customNameKn ?? product.masterProduct?.nameKn ?? null,
          imageUrl: product.customImageUrl ?? product.masterProduct?.imageUrl ?? null,
          unitType: product.unitType,
          packSizeLabel: product.masterProduct?.packSizeLabel ?? null,
          netQuantityLabel: product.masterProduct?.netQuantityLabel ?? null,
          unitPricePaise,
          mrpPaise: product.mrpPaise,
          quantity: item.quantity,
          selectedWeightGrams: weightGrams,
          lineTotalPaise,
        });
      }

      // Persist cart strictly within the single store's RLS context when user or session is known.
      const userId = actor?.userId;
      const sessionToken = !userId ? actor?.sessionToken : undefined;
      if (userId || sessionToken) {
        const existingCart = await tx.cart.findFirst({
          where: {
            storeId: store.id,
            ...(userId ? { userId } : { sessionToken }),
          },
          select: { id: true },
        });

        let cartId: string;
        if (existingCart) {
          cartId = existingCart.id;
          await tx.cart.update({
            where: { id: cartId },
            data: { fulfillmentType: input.fulfillmentType },
          });
          await tx.cartItem.deleteMany({
            where: { cartId, storeId: store.id },
          });
        } else {
          const createdCart = await tx.cart.create({
            data: {
              storeId: store.id,
              userId: userId ?? null,
              sessionToken: sessionToken ?? null,
              fulfillmentType: input.fulfillmentType,
            },
            select: { id: true },
          });
          cartId = createdCart.id;
        }

        if (lines.length > 0) {
          await tx.cartItem.createMany({
            data: lines.map((line) => ({
              cartId,
              storeId: store.id,
              storeProductId: line.storeProductId,
              quantity: line.quantity,
              selectedWeightGrams: line.selectedWeightGrams,
            })),
          });
        }
      }

      return lines;
    });

    const totals = computeCartTotals(
      validatedLines.map((l) => l.lineTotalPaise),
      {
        minOrderPaise: store.minOrderPaise,
        deliveryFeePaise: store.deliveryFeePaise,
        freeDeliveryAbovePaise: store.freeDeliveryAbovePaise,
      },
      input.fulfillmentType,
    );

    return {
      storeId: store.id,
      storeSlug: store.slug,
      fulfillmentType: input.fulfillmentType,
      items: validatedLines,
      ...totals,
    };
  }
}
