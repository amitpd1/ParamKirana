import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type PaymentStatus, Prisma } from '@paramkirana/db';
import {
  type CancelOrderInput,
  type CustomerOrdersQuery,
  type FulfillmentType,
  type OrderStatus,
  type PaymentMethod,
  type PlaceOrderInput,
  canTransition,
} from '@paramkirana/shared';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import {
  DOMAIN_EVENTS,
  type OrderEscalationCancelEvent,
  type OrderPlacedEvent,
  type OrderStatusChangedEvent,
} from '../../events/domain-events';
import {
  type CartTotalsSummary,
  computeCartTotals,
  getAllowedWeightSteps,
  isLooseUnitType,
  resolveCartLineUnitPricePaise,
} from '../cart/cart-pricing.util';
import { computeStoreOpenNow } from '../storefront/storefront-hours.util';
import {
  buildUpiIntentUri,
  generateOrderNumber,
  generatePickupCode,
} from './upi-intent.util';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SLUG_LENGTH = 100;

const ORDER_PRODUCT_INCLUDE = {
  masterProduct: {
    select: {
      nameEn: true,
      nameKn: true,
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

type OrderProductRow = Prisma.StoreProductGetPayload<{ include: typeof ORDER_PRODUCT_INCLUDE }>;

const CUSTOMER_ORDER_STORE_SELECT = {
  id: true,
  slug: true,
  name: true,
  logoUrl: true,
  phone: true,
  whatsappOptIn: true,
  whatsappNumber: true,
  addressLine: true,
  landmark: true,
  city: true,
  pincode: true,
  upiId: true,
  upiPayeeName: true,
  status: true,
  supportsPickup: true,
  supportsDelivery: true,
  minOrderPaise: true,
  deliveryFeePaise: true,
  freeDeliveryAbovePaise: true,
} as const satisfies Prisma.StoreSelect;

export interface CustomerOrderItemView {
  id: string;
  storeProductId: string;
  nameSnapshotEn: string;
  nameSnapshotKn: string | null;
  unitPricePaise: number;
  quantity: number;
  weightGrams: number | null;
  lineTotalPaise: number;
  status: 'ACTIVE' | 'UNAVAILABLE_REMOVED' | 'QUANTITY_ADJUSTED';
}

export interface CustomerOrderEventView {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: string;
  reason: string | null;
  createdAt: string;
}

export interface CustomerOrderStoreView {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  phone: string;
  whatsappOptIn: boolean;
  whatsappNumber: string | null;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  upiId: string | null;
  upiPayeeName: string | null;
}

export interface CustomerOrderDetailView {
  id: string;
  orderNumber: string;
  storeId: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  addressSnapshotJson: unknown;
  pickupCode: string | null;
  estimatedReadyMinutes: number | null;
  customerNote: string | null;
  placedAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  upiIntentUri: string | null;
  store: CustomerOrderStoreView;
  items: CustomerOrderItemView[];
  events: CustomerOrderEventView[];
}

export interface ReorderAvailableItem {
  storeProductId: string;
  nameEn: string;
  nameKn: string | null;
  quantity: number;
  selectedWeightGrams: number | null;
  previousUnitPricePaise: number;
  currentUnitPricePaise: number;
  lineTotalPaise: number;
  priceChanged: boolean;
  priceDeltaPaise: number;
}

export interface ReorderUnavailableItem {
  storeProductId: string;
  nameSnapshotEn: string;
  nameSnapshotKn: string | null;
  quantity: number;
  weightGrams: number | null;
  reason: 'OUT_OF_STOCK' | 'REMOVED' | 'WEIGHT_UNAVAILABLE';
}

export interface ReorderPriceChangedItem {
  storeProductId: string;
  nameEn: string;
  previousUnitPricePaise: number;
  currentUnitPricePaise: number;
  deltaPaise: number;
}

export interface ReorderResult {
  storeId: string;
  storeSlug: string;
  fulfillmentType: FulfillmentType;
  availableItems: ReorderAvailableItem[];
  unavailableItems: ReorderUnavailableItem[];
  priceChangedItems: ReorderPriceChangedItem[];
  totals: CartTotalsSummary;
}

function mapStoreForCustomer(
  store: Prisma.StoreGetPayload<{ select: typeof CUSTOMER_ORDER_STORE_SELECT }>,
): CustomerOrderStoreView {
  return {
    id: store.id,
    slug: store.slug,
    name: store.name,
    logoUrl: store.logoUrl,
    phone: store.phone,
    whatsappOptIn: store.whatsappOptIn,
    whatsappNumber: store.whatsappOptIn ? store.whatsappNumber : null,
    addressLine: store.addressLine,
    landmark: store.landmark,
    city: store.city,
    pincode: store.pincode,
    upiId: store.upiId,
    upiPayeeName: store.upiPayeeName,
  };
}

@Injectable()
export class CustomerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private assertValidOrderId(orderId: string): void {
    if (!UUID_REGEX.test(orderId)) {
      throw new BadRequestException({
        code: 'INVALID_ORDER_ID',
        message: 'Invalid order identifier.',
      });
    }
  }

  async placeOrder(
    actor: AccessTokenPayload,
    rawSlug: string,
    input: PlaceOrderInput,
    nowUtc: Date = new Date(),
  ): Promise<{ order: CustomerOrderDetailView }> {
    const slug = rawSlug.trim().toLowerCase();
    if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const { user, store } = await this.prisma.withSystem(async (tx) => {
      const [foundUser, foundStore] = await Promise.all([
        tx.user.findUnique({
          where: { id: actor.sub },
          select: { id: true, deletedAt: true },
        }),
        tx.store.findUnique({
          where: { slug },
          select: {
            ...CUSTOMER_ORDER_STORE_SELECT,
            isOpenNow: true,
            hoursJson: true,
            deliveryPincodes: true,
          },
        }),
      ]);
      return { user: foundUser, store: foundStore };
    });

    if (!user || user.deletedAt !== null) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_NOT_ACTIVE',
        message: 'Account is not active.',
      });
    }

    if (!store || store.status !== 'LIVE') {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    if (!computeStoreOpenNow(store.isOpenNow, store.hoursJson, nowUtc)) {
      throw new ConflictException({
        code: 'STORE_CLOSED',
        message: 'This store is currently closed and not accepting orders.',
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

    if (input.fulfillmentType === 'DELIVERY') {
      if (!input.deliveryAddress) {
        throw new BadRequestException({
          code: 'DELIVERY_ADDRESS_REQUIRED',
          message: 'Delivery address is required for delivery orders.',
        });
      }
      const serviceablePincodes = new Set<string>([store.pincode, ...store.deliveryPincodes]);
      if (!serviceablePincodes.has(input.deliveryAddress.pincode)) {
        throw new BadRequestException({
          code: 'PINCODE_NOT_SERVICEABLE',
          message: 'This store does not deliver to the selected pincode.',
          pincode: input.deliveryAddress.pincode,
        });
      }
    }

    // Merge duplicate (storeProductId, selectedWeightGrams) entries.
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

    // Single atomic transaction inside the store's RLS context.
    const createdOrder = await this.prisma.withStore(store.id, async (tx) => {
      const storeCustomer = await tx.storeCustomer.findFirst({
        where: { storeId: store.id, userId: actor.sub },
        select: { id: true, isBlocked: true },
      });

      if (storeCustomer?.isBlocked) {
        throw new ForbiddenException({
          code: 'CUSTOMER_BLOCKED',
          message: 'You cannot place orders at this store.',
        });
      }

      const products: OrderProductRow[] = await tx.storeProduct.findMany({
        where: {
          storeId: store.id,
          id: { in: uniqueProductIds },
        },
        include: ORDER_PRODUCT_INCLUDE,
      });

      const productById = new Map<string, OrderProductRow>();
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
          message: 'One or more items are currently out of stock.',
          itemIds: unavailableIds,
        });
      }

      const orderItemsCreate = normalizedItems.map((item) => {
        const product = productById.get(item.storeProductId)!;
        const { unitPricePaise, weightGrams } = resolveCartLineUnitPricePaise({
          storeProductId: product.id,
          pricePaise: product.pricePaise,
          unitType: product.unitType,
          weightStepsGrams: product.weightStepsGrams,
          selectedWeightGrams: item.selectedWeightGrams,
        });
        const lineTotalPaise = unitPricePaise * item.quantity;

        return {
          storeId: store.id,
          storeProductId: product.id,
          nameSnapshotEn: product.customNameEn ?? product.masterProduct?.nameEn ?? 'Unnamed item',
          nameSnapshotKn: product.customNameKn ?? product.masterProduct?.nameKn ?? null,
          unitPricePaise,
          quantity: item.quantity,
          weightGrams,
          lineTotalPaise,
          status: 'ACTIVE' as const,
        };
      });

      const totals = computeCartTotals(
        orderItemsCreate.map((i) => i.lineTotalPaise),
        {
          minOrderPaise: store.minOrderPaise,
          deliveryFeePaise: store.deliveryFeePaise,
          freeDeliveryAbovePaise: store.freeDeliveryAbovePaise,
        },
        input.fulfillmentType,
      );

      if (input.fulfillmentType === 'DELIVERY' && !totals.meetsMinOrder) {
        throw new BadRequestException({
          code: 'MIN_ORDER_NOT_MET',
          message: 'Order subtotal is below the store minimum order amount for delivery.',
          minOrderPaise: store.minOrderPaise,
          subtotalPaise: totals.subtotalPaise,
        });
      }

      const orderNumber = generateOrderNumber();
      const pickupCode = input.fulfillmentType === 'PICKUP' ? generatePickupCode() : null;
      const addressSnapshot =
        input.fulfillmentType === 'DELIVERY' && input.deliveryAddress
          ? (input.deliveryAddress as Prisma.InputJsonValue)
          : Prisma.JsonNull;

      const order = await tx.order.create({
        data: {
          orderNumber,
          storeId: store.id,
          routingMode: 'DIRECT',
          customerUserId: actor.sub,
          status: 'PLACED',
          fulfillmentType: input.fulfillmentType,
          paymentMethod: input.paymentMethod,
          paymentStatus: 'PENDING',
          subtotalPaise: totals.subtotalPaise,
          deliveryFeePaise: totals.deliveryFeePaise,
          totalPaise: totals.totalPaise,
          addressSnapshotJson: addressSnapshot,
          pickupCode,
          customerNote: input.customerNote ?? null,
          items: {
            create: orderItemsCreate,
          },
          events: {
            create: {
              storeId: store.id,
              fromStatus: null,
              toStatus: 'PLACED',
              actorUserId: actor.sub,
              actorType: 'CUSTOMER',
            },
          },
        },
        include: {
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
        },
      });

      if (storeCustomer) {
        await tx.storeCustomer.update({
          where: { id: storeCustomer.id },
          data: {
            orderCount: { increment: 1 },
            lastOrderAt: order.placedAt,
          },
        });
      } else {
        await tx.storeCustomer.create({
          data: {
            storeId: store.id,
            userId: actor.sub,
            isBlocked: false,
            orderCount: 1,
            lastOrderAt: order.placedAt,
          },
        });
      }

      // Clear customer's persisted cart for this store after successful order creation.
      const existingCart = await tx.cart.findFirst({
        where: { storeId: store.id, userId: actor.sub },
        select: { id: true },
      });
      if (existingCart) {
        await tx.cartItem.deleteMany({
          where: { cartId: existingCart.id, storeId: store.id },
        });
      }

      return order;
    });

    // Post-commit non-blocking event emission: triggers BullMQ alert escalation & Socket.IO
    // asynchronously without making the customer wait for notifications.
    const placedEvent: OrderPlacedEvent = {
      orderId: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      storeId: store.id,
      totalPaise: createdOrder.totalPaise,
      itemCount: createdOrder.items.length,
      fulfillmentType: createdOrder.fulfillmentType,
      placedAt: createdOrder.placedAt.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_PLACED, placedEvent);

    appLogger.info(
      {
        event: 'customer_order_placed',
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        storeId: store.id,
        fulfillmentType: createdOrder.fulfillmentType,
        totalPaise: createdOrder.totalPaise,
        itemCount: createdOrder.items.length,
      },
      'Customer order placed',
    );

    const storeView = mapStoreForCustomer(store);
    const upiIntentUri = buildUpiIntentUri({
      upiId: store.upiId,
      payeeName: store.upiPayeeName ?? store.name,
      amountPaise: createdOrder.totalPaise,
      orderNumber: createdOrder.orderNumber,
    });

    return {
      order: {
        id: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        storeId: createdOrder.storeId,
        status: createdOrder.status,
        fulfillmentType: createdOrder.fulfillmentType,
        paymentMethod: createdOrder.paymentMethod,
        paymentStatus: createdOrder.paymentStatus,
        subtotalPaise: createdOrder.subtotalPaise,
        deliveryFeePaise: createdOrder.deliveryFeePaise,
        totalPaise: createdOrder.totalPaise,
        addressSnapshotJson: createdOrder.addressSnapshotJson,
        pickupCode: createdOrder.pickupCode,
        estimatedReadyMinutes: createdOrder.estimatedReadyMinutes,
        customerNote: createdOrder.customerNote,
        placedAt: createdOrder.placedAt.toISOString(),
        acceptedAt: createdOrder.acceptedAt?.toISOString() ?? null,
        completedAt: createdOrder.completedAt?.toISOString() ?? null,
        upiIntentUri,
        store: storeView,
        items: createdOrder.items.map((item) => ({
          id: item.id,
          storeProductId: item.storeProductId,
          nameSnapshotEn: item.nameSnapshotEn,
          nameSnapshotKn: item.nameSnapshotKn,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          weightGrams: item.weightGrams,
          lineTotalPaise: item.lineTotalPaise,
          status: item.status,
        })),
        events: createdOrder.events.map((ev) => ({
          id: ev.id,
          fromStatus: ev.fromStatus,
          toStatus: ev.toStatus,
          actorType: ev.actorType,
          reason: ev.reason,
          createdAt: ev.createdAt.toISOString(),
        })),
      },
    };
  }

  async listCustomerOrders(
    actor: AccessTokenPayload,
    query: CustomerOrdersQuery,
  ): Promise<{
    orders: Array<{
      id: string;
      orderNumber: string;
      storeId: string;
      status: OrderStatus;
      fulfillmentType: FulfillmentType;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      subtotalPaise: number;
      deliveryFeePaise: number;
      totalPaise: number;
      itemCount: number;
      placedAt: string;
      completedAt: string | null;
      store: {
        id: string;
        slug: string;
        name: string;
        logoUrl: string | null;
        pincode: string;
      };
      items: CustomerOrderItemView[];
    }>;
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const normalizedSlug = query.storeSlug?.trim().toLowerCase();

    const rows = await this.prisma.withSystem((tx) =>
      tx.order.findMany({
        where: {
          customerUserId: actor.sub,
          ...(normalizedSlug ? { store: { slug: normalizedSlug } } : {}),
        },
        include: {
          store: {
            select: {
              id: true,
              slug: true,
              name: true,
              logoUrl: true,
              pincode: true,
            },
          },
          items: true,
        },
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
    );

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

    return {
      orders: page.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        storeId: order.storeId,
        status: order.status,
        fulfillmentType: order.fulfillmentType,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        subtotalPaise: order.subtotalPaise,
        deliveryFeePaise: order.deliveryFeePaise,
        totalPaise: order.totalPaise,
        itemCount: order.items.filter((i) => i.status !== 'UNAVAILABLE_REMOVED').length,
        placedAt: order.placedAt.toISOString(),
        completedAt: order.completedAt?.toISOString() ?? null,
        store: order.store,
        items: order.items.map((item) => ({
          id: item.id,
          storeProductId: item.storeProductId,
          nameSnapshotEn: item.nameSnapshotEn,
          nameSnapshotKn: item.nameSnapshotKn,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          weightGrams: item.weightGrams,
          lineTotalPaise: item.lineTotalPaise,
          status: item.status,
        })),
      })),
      nextCursor,
      hasMore,
    };
  }

  async getCustomerOrderDetail(
    actor: AccessTokenPayload,
    orderId: string,
  ): Promise<{ order: CustomerOrderDetailView }> {
    this.assertValidOrderId(orderId);

    const found = await this.prisma.withSystem((tx) =>
      tx.order.findFirst({
        where: {
          id: orderId,
          customerUserId: actor.sub,
        },
        include: {
          store: { select: CUSTOMER_ORDER_STORE_SELECT },
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
        },
      }),
    );

    if (!found) {
      throw new NotFoundException({
        code: 'ORDER_NOT_FOUND',
        message: 'Order not found.',
      });
    }

    const upiIntentUri = buildUpiIntentUri({
      upiId: found.store.upiId,
      payeeName: found.store.upiPayeeName ?? found.store.name,
      amountPaise: found.totalPaise,
      orderNumber: found.orderNumber,
    });

    return {
      order: {
        id: found.id,
        orderNumber: found.orderNumber,
        storeId: found.storeId,
        status: found.status,
        fulfillmentType: found.fulfillmentType,
        paymentMethod: found.paymentMethod,
        paymentStatus: found.paymentStatus,
        subtotalPaise: found.subtotalPaise,
        deliveryFeePaise: found.deliveryFeePaise,
        totalPaise: found.totalPaise,
        addressSnapshotJson: found.addressSnapshotJson,
        pickupCode: found.pickupCode,
        estimatedReadyMinutes: found.estimatedReadyMinutes,
        customerNote: found.customerNote,
        placedAt: found.placedAt.toISOString(),
        acceptedAt: found.acceptedAt?.toISOString() ?? null,
        completedAt: found.completedAt?.toISOString() ?? null,
        upiIntentUri,
        store: mapStoreForCustomer(found.store),
        items: found.items.map((item) => ({
          id: item.id,
          storeProductId: item.storeProductId,
          nameSnapshotEn: item.nameSnapshotEn,
          nameSnapshotKn: item.nameSnapshotKn,
          unitPricePaise: item.unitPricePaise,
          quantity: item.quantity,
          weightGrams: item.weightGrams,
          lineTotalPaise: item.lineTotalPaise,
          status: item.status,
        })),
        events: found.events.map((ev) => ({
          id: ev.id,
          fromStatus: ev.fromStatus,
          toStatus: ev.toStatus,
          actorType: ev.actorType,
          reason: ev.reason,
          createdAt: ev.createdAt.toISOString(),
        })),
      },
    };
  }

  async cancelOrder(
    actor: AccessTokenPayload,
    orderId: string,
    input: CancelOrderInput,
  ): Promise<{ orderId: string; status: 'CANCELLED'; cancelledAt: string }> {
    this.assertValidOrderId(orderId);

    const existing = await this.prisma.withSystem((tx) =>
      tx.order.findFirst({
        where: {
          id: orderId,
          customerUserId: actor.sub,
        },
        select: {
          id: true,
          storeId: true,
          status: true,
          fulfillmentType: true,
          totalPaise: true,
        },
      }),
    );

    if (!existing) {
      throw new NotFoundException({
        code: 'ORDER_NOT_FOUND',
        message: 'Order not found.',
      });
    }

    if (!canTransition(existing.status, 'CANCELLED', 'CUSTOMER', existing.fulfillmentType)) {
      throw new ConflictException({
        code: 'ORDER_CANNOT_BE_CANCELLED',
        message: 'Orders can only be cancelled while waiting for store acceptance.',
        currentStatus: existing.status,
      });
    }

    const now = new Date();
    const reason = input.reason ?? 'Cancelled by customer';

    await this.prisma.withStore(existing.storeId, async (tx) => {
      // Atomic conditional update ensures customer cancel cannot race with owner accept.
      const result = await tx.order.updateMany({
        where: {
          id: orderId,
          storeId: existing.storeId,
          customerUserId: actor.sub,
          status: 'PLACED',
        },
        data: {
          status: 'CANCELLED',
          completedAt: now,
        },
      });

      if (result.count === 0) {
        throw new ConflictException({
          code: 'ORDER_ALREADY_HANDLED',
          message: 'Order has already been accepted or updated by the store.',
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId,
          storeId: existing.storeId,
          fromStatus: 'PLACED',
          toStatus: 'CANCELLED',
          actorUserId: actor.sub,
          actorType: 'CUSTOMER',
          reason,
        },
      });
    });

    const nowIso = now.toISOString();
    const statusEvent: OrderStatusChangedEvent = {
      orderId,
      storeId: existing.storeId,
      previousStatus: 'PLACED',
      status: 'CANCELLED',
      totalPaise: existing.totalPaise,
      updatedAt: nowIso,
    };
    const cancelEscalationEvent: OrderEscalationCancelEvent = {
      orderId,
      storeId: existing.storeId,
      reason: 'CANCELLED',
      cancelledAt: nowIso,
    };

    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL, cancelEscalationEvent);

    appLogger.info(
      { event: 'customer_order_cancelled', orderId, storeId: existing.storeId },
      'Customer cancelled PLACED order',
    );

    return {
      orderId,
      status: 'CANCELLED',
      cancelledAt: nowIso,
    };
  }

  async reorderFromPastOrder(
    actor: AccessTokenPayload,
    orderId: string,
  ): Promise<ReorderResult> {
    this.assertValidOrderId(orderId);

    const pastOrder = await this.prisma.withSystem((tx) =>
      tx.order.findFirst({
        where: {
          id: orderId,
          customerUserId: actor.sub,
        },
        include: {
          store: { select: CUSTOMER_ORDER_STORE_SELECT },
          items: true,
        },
      }),
    );

    if (!pastOrder) {
      throw new NotFoundException({
        code: 'ORDER_NOT_FOUND',
        message: 'Order not found.',
      });
    }

    if (pastOrder.store.status !== 'LIVE') {
      throw new ConflictException({
        code: 'STORE_UNAVAILABLE',
        message: 'This store is not currently accepting orders.',
      });
    }

    const reorderablePastItems = pastOrder.items.filter(
      (item) => item.status !== 'UNAVAILABLE_REMOVED' && item.quantity > 0,
    );
    const productIds = Array.from(new Set(reorderablePastItems.map((i) => i.storeProductId)));

    const { availableItems, unavailableItems, priceChangedItems } = await this.prisma.withStore(
      pastOrder.storeId,
      async (tx) => {
        const products: OrderProductRow[] =
          productIds.length > 0
            ? await tx.storeProduct.findMany({
                where: {
                  storeId: pastOrder.storeId,
                  id: { in: productIds },
                },
                include: ORDER_PRODUCT_INCLUDE,
              })
            : [];

        const productById = new Map<string, OrderProductRow>();
        for (const product of products) {
          productById.set(product.id, product);
        }

        const available: ReorderAvailableItem[] = [];
        const unavailable: ReorderUnavailableItem[] = [];
        const priceChanged: ReorderPriceChangedItem[] = [];

        for (const pastItem of reorderablePastItems) {
          const product = productById.get(pastItem.storeProductId);
          if (
            !product ||
            product.reviewStatus !== 'APPROVED' ||
            product.category.isRestricted ||
            (product.masterProduct &&
              (product.masterProduct.status !== 'ACTIVE' || product.masterProduct.isRestricted))
          ) {
            unavailable.push({
              storeProductId: pastItem.storeProductId,
              nameSnapshotEn: pastItem.nameSnapshotEn,
              nameSnapshotKn: pastItem.nameSnapshotKn,
              quantity: pastItem.quantity,
              weightGrams: pastItem.weightGrams,
              reason: 'REMOVED',
            });
            continue;
          }

          if (!product.inStock) {
            unavailable.push({
              storeProductId: pastItem.storeProductId,
              nameSnapshotEn: pastItem.nameSnapshotEn,
              nameSnapshotKn: pastItem.nameSnapshotKn,
              quantity: pastItem.quantity,
              weightGrams: pastItem.weightGrams,
              reason: 'OUT_OF_STOCK',
            });
            continue;
          }

          let currentUnitPricePaise: number;
          let selectedWeightGrams: number | null = null;

          if (isLooseUnitType(product.unitType)) {
            const allowedSteps = getAllowedWeightSteps(product.unitType, product.weightStepsGrams);
            if (pastItem.weightGrams === null || !allowedSteps.includes(pastItem.weightGrams)) {
              unavailable.push({
                storeProductId: pastItem.storeProductId,
                nameSnapshotEn: pastItem.nameSnapshotEn,
                nameSnapshotKn: pastItem.nameSnapshotKn,
                quantity: pastItem.quantity,
                weightGrams: pastItem.weightGrams,
                reason: 'WEIGHT_UNAVAILABLE',
              });
              continue;
            }
            selectedWeightGrams = pastItem.weightGrams;
            currentUnitPricePaise = Math.max(
              1,
              Math.round((product.pricePaise * selectedWeightGrams) / 1000),
            );
          } else {
            currentUnitPricePaise = product.pricePaise;
          }

          const nameEn = product.customNameEn ?? product.masterProduct?.nameEn ?? pastItem.nameSnapshotEn;
          const nameKn = product.customNameKn ?? product.masterProduct?.nameKn ?? pastItem.nameSnapshotKn;
          const priceDeltaPaise = currentUnitPricePaise - pastItem.unitPricePaise;
          const hasPriceChanged = priceDeltaPaise !== 0;

          available.push({
            storeProductId: product.id,
            nameEn,
            nameKn,
            quantity: pastItem.quantity,
            selectedWeightGrams,
            previousUnitPricePaise: pastItem.unitPricePaise,
            currentUnitPricePaise,
            lineTotalPaise: currentUnitPricePaise * pastItem.quantity,
            priceChanged: hasPriceChanged,
            priceDeltaPaise,
          });

          if (hasPriceChanged) {
            priceChanged.push({
              storeProductId: product.id,
              nameEn,
              previousUnitPricePaise: pastItem.unitPricePaise,
              currentUnitPricePaise,
              deltaPaise: priceDeltaPaise,
            });
          }
        }

        // Populate customer's store-scoped cart with currently available items.
        if (available.length > 0) {
          const existingCart = await tx.cart.findFirst({
            where: { storeId: pastOrder.storeId, userId: actor.sub },
            select: { id: true },
          });

          let cartId: string;
          if (existingCart) {
            cartId = existingCart.id;
            await tx.cart.update({
              where: { id: cartId },
              data: { fulfillmentType: pastOrder.fulfillmentType },
            });
            await tx.cartItem.deleteMany({
              where: { cartId, storeId: pastOrder.storeId },
            });
          } else {
            const createdCart = await tx.cart.create({
              data: {
                storeId: pastOrder.storeId,
                userId: actor.sub,
                fulfillmentType: pastOrder.fulfillmentType,
              },
              select: { id: true },
            });
            cartId = createdCart.id;
          }

          await tx.cartItem.createMany({
            data: available.map((item) => ({
              cartId,
              storeId: pastOrder.storeId,
              storeProductId: item.storeProductId,
              quantity: item.quantity,
              selectedWeightGrams: item.selectedWeightGrams,
            })),
          });
        }

        return {
          availableItems: available,
          unavailableItems: unavailable,
          priceChangedItems: priceChanged,
        };
      },
    );

    const totals = computeCartTotals(
      availableItems.map((item) => item.lineTotalPaise),
      {
        minOrderPaise: pastOrder.store.minOrderPaise,
        deliveryFeePaise: pastOrder.store.deliveryFeePaise,
        freeDeliveryAbovePaise: pastOrder.store.freeDeliveryAbovePaise,
      },
      pastOrder.fulfillmentType,
    );

    return {
      storeId: pastOrder.storeId,
      storeSlug: pastOrder.store.slug,
      fulfillmentType: pastOrder.fulfillmentType,
      availableItems,
      unavailableItems,
      priceChangedItems,
      totals,
    };
  }
}
