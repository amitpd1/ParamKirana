import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Order, type OrderItem, type Prisma } from '@paramkirana/db';
import {
  type AcceptOrderSchema,
  type DeliveryHelperDeliverSchema,
  type EditOrderItemsSchema,
  InvalidOrderTransitionError,
  type MarkPaymentReceivedSchema,
  type OrderActorRole,
  type OrderStatus,
  type OwnerDailySummaryQuerySchema,
  type OwnerOrdersQuerySchema,
  type RejectOrderSchema,
  type TransitionOrderStatusSchema,
  assertTransition,
  isEditableStatus,
  maskPhone,
} from '@paramkirana/shared';
import type { z } from 'zod';
import { FCM_PROVIDER, type FcmProvider } from '../../adapters/interfaces';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import {
  DOMAIN_EVENTS,
  type OrderEscalationCancelEvent,
  type OrderItemChangeSummary,
  type OrderItemsUpdatedEvent,
  type OrderStatusChangedEvent,
} from '../../events/domain-events';
import {
  createSignedDeliveryToken,
  hashDeliveryToken,
  verifySignedDeliveryToken,
} from './delivery-token.util';
import {
  computeOrderLineTotalPaise,
  getIstDateRangeUtc,
  isUuid,
  recalculateOrderTotals,
} from './order-math.util';

export type OwnerOrdersQuery = z.infer<typeof OwnerOrdersQuerySchema>;
export type AcceptOrderInput = z.infer<typeof AcceptOrderSchema>;
export type RejectOrderInput = z.infer<typeof RejectOrderSchema>;
export type EditOrderItemsInput = z.infer<typeof EditOrderItemsSchema>;
export type TransitionOrderStatusInput = z.infer<typeof TransitionOrderStatusSchema>;
export type MarkPaymentReceivedInput = z.infer<typeof MarkPaymentReceivedSchema>;
export type OwnerDailySummaryQuery = z.infer<typeof OwnerDailySummaryQuerySchema>;
export type DeliveryHelperDeliverInput = z.infer<typeof DeliveryHelperDeliverSchema>;

export interface SanitizedOrder extends Omit<Order, 'deliveryHelperTokenHash'> {
  hasActiveDeliveryLink: boolean;
}

export interface DailyOrderSummary {
  dateIst: string;
  totalOrders: number;
  placedOrders: number;
  acceptedOrders: number;
  readyOrders: number;
  outForDeliveryOrders: number;
  deliveredOrders: number;
  rejectedOrders: number;
  declinedTimeoutOrders: number;
  cancelledOrders: number;
  grossSalesPaise: number;
  deliveredSalesPaise: number;
  confirmedPaymentsPaise: number;
  pendingPaymentsCount: number;
  pendingPaymentsPaise: number;
}

export interface DeliveryHelperOrderView {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  storeName: string;
  storePhoneMasked: string;
  customerName: string | null;
  customerPhoneMasked: string;
  addressSnapshot: Prisma.JsonValue | null;
  customerNote: string | null;
  items: Array<{
    id: string;
    nameEn: string;
    nameKn: string | null;
    quantity: number;
    weightGrams: number | null;
    lineTotalPaise: number;
  }>;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  paymentMethod: Order['paymentMethod'];
  paymentStatus: Order['paymentStatus'];
  amountToCollectPaise: number;
  expiresAt: string;
}

function sanitizeOrder(order: Order): SanitizedOrder {
  const { deliveryHelperTokenHash, ...rest } = order;
  return {
    ...rest,
    hasActiveDeliveryLink: Boolean(deliveryHelperTokenHash),
  };
}

@Injectable()
export class OwnerOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    @Inject(FCM_PROVIDER) private readonly fcmProvider: FcmProvider,
  ) {}

  private requireStoreId(user: AccessTokenPayload): string {
    if (!user.storeId) {
      throw new ForbiddenException({
        code: 'NO_STORE_ASSOCIATED',
        message: 'No store is associated with this owner account',
      });
    }
    return user.storeId;
  }

  private resolveActorRole(user: AccessTokenPayload): OrderActorRole {
    return user.role === 'STAFF' ? 'STAFF' : 'OWNER';
  }

  private assertValidOrderId(orderId: string): void {
    if (!isUuid(orderId)) {
      throw new BadRequestException({
        code: 'INVALID_ORDER_ID',
        message: 'orderId must be a valid UUID',
      });
    }
  }

  private async cancelEscalationAndAlarm(
    storeId: string,
    orderId: string,
    reason: OrderEscalationCancelEvent['reason'],
  ): Promise<void> {
    const cancelEvent: OrderEscalationCancelEvent = {
      orderId,
      storeId,
      reason,
      cancelledAt: new Date().toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL, cancelEvent);

    try {
      const dispatchInfo = await this.prisma.withSystem(async (tx) => {
        const store = await tx.store.findUnique({
          where: { id: storeId },
          select: { ownerUserId: true, phone: true },
        });
        if (!store) {
          return null;
        }
        const sessions = await tx.refreshSession.findMany({
          where: {
            userId: store.ownerUserId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            fcmToken: { not: null },
          },
          select: { fcmToken: true },
        });
        const tokens = Array.from(
          new Set(
            sessions
              .map((s) => s.fcmToken)
              .filter((t): t is string => typeof t === 'string' && t.length > 0),
          ),
        );
        return { tokens, storePhone: store.phone };
      });

      if (!dispatchInfo || dispatchInfo.tokens.length === 0) {
        return;
      }

      const fcmResult = await this.fcmProvider.sendHighPriorityData({
        tokens: dispatchInfo.tokens,
        data: {
          type: 'CANCEL_ALARM',
          orderId,
          storeId,
          reason,
        },
      });

      await this.prisma.withStore(storeId, async (tx) => {
        await tx.messageLog.create({
          data: {
            storeId,
            orderId,
            channel: 'FCM',
            templateKey: 'CANCEL_ALARM',
            recipientMasked: maskPhone(dispatchInfo.storePhone),
            status: fcmResult.delivered ? 'SENT' : 'FAILED',
            providerMessageId: fcmResult.providerMessageId,
          },
        });
      });
    } catch (error) {
      appLogger.warn(
        {
          storeId,
          orderId,
          reason,
          err: error instanceof Error ? error.message : 'Unknown CANCEL_ALARM dispatch error',
        },
        'Failed to dispatch CANCEL_ALARM FCM after order handling',
      );
    }
  }

  async listOrders(
    user: AccessTokenPayload,
    query: OwnerOrdersQuery,
  ): Promise<{ orders: Array<Record<string, unknown>>; nextCursor: string | null }> {
    const storeId = this.requireStoreId(user);
    const dateRange = query.date ? getIstDateRangeUtc(query.date) : null;
    if (query.date && !dateRange) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'date must be a valid calendar date in YYYY-MM-DD format',
      });
    }

    return this.prisma.withStore(storeId, async (tx) => {
      const rows = await tx.order.findMany({
        where: {
          storeId,
          ...(query.status ? { status: query.status } : {}),
          ...(dateRange
            ? {
                placedAt: {
                  gte: dateRange.startUtc,
                  lt: dateRange.endUtc,
                },
              }
            : {}),
        },
        include: {
          items: true,
          customer: {
            select: { id: true, name: true, phone: true },
          },
        },
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

      const orders = page.map((row) => {
        const { customer, items, ...orderCore } = row;
        return {
          ...sanitizeOrder(orderCore),
          itemCount: items.filter((item) => item.status !== 'UNAVAILABLE_REMOVED').length,
          items,
          customer: {
            id: customer.id,
            name: customer.name,
            phoneMasked: maskPhone(customer.phone),
          },
        };
      });

      return { orders, nextCursor };
    });
  }

  async getOrderDetail(
    user: AccessTokenPayload,
    orderId: string,
  ): Promise<{ order: Record<string, unknown> }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);

    const detail = await this.prisma.withStore(storeId, async (tx) => {
      const found = await tx.order.findFirst({
        where: { id: orderId, storeId },
        include: {
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
          payments: { orderBy: { createdAt: 'desc' } },
          customer: { select: { id: true, name: true, phone: true } },
        },
      });

      if (!found) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      const { customer, items, events, payments, ...orderCore } = found;
      return {
        ...sanitizeOrder(orderCore),
        items,
        events,
        payments,
        customer: {
          id: customer.id,
          name: customer.name,
          phoneMasked: maskPhone(customer.phone),
        },
      };
    });

    return { order: detail };
  }

  async acceptOrder(
    user: AccessTokenPayload,
    orderId: string,
    input: AcceptOrderInput,
  ): Promise<{ order: SanitizedOrder }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);
    const actorRole = this.resolveActorRole(user);
    const now = new Date();

    const acceptedOrder = await this.prisma.withStore(storeId, async (tx) => {
      // Atomic conditional update prevents double-accept race across two owner/staff devices
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          storeId,
          status: 'PLACED',
        },
        data: {
          status: 'ACCEPTED',
          acceptedAt: now,
          estimatedReadyMinutes: input.estimatedReadyMinutes,
        },
      });

      if (updated.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, storeId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException({
            code: 'ORDER_NOT_FOUND',
            message: 'Order not found',
          });
        }
        throw new ConflictException({
          code: 'ORDER_ALREADY_HANDLED',
          currentStatus: existing.status,
          message: `Order has already been handled (current status: ${existing.status})`,
        });
      }

      const saved = await tx.order.findFirst({
        where: { id: orderId, storeId },
      });
      if (!saved) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: saved.id,
          storeId,
          fromStatus: 'PLACED',
          toStatus: 'ACCEPTED',
          actorUserId: user.sub,
          actorType: actorRole,
          metadataJson: {
            estimatedReadyMinutes: input.estimatedReadyMinutes,
          },
        },
      });

      return saved;
    });

    await this.cancelEscalationAndAlarm(storeId, acceptedOrder.id, 'ACCEPTED');

    const statusEvent: OrderStatusChangedEvent = {
      orderId: acceptedOrder.id,
      storeId,
      previousStatus: 'PLACED',
      status: 'ACCEPTED',
      totalPaise: acceptedOrder.totalPaise,
      estimatedReadyMinutes: acceptedOrder.estimatedReadyMinutes ?? undefined,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);

    appLogger.info(
      {
        storeId,
        orderId: acceptedOrder.id,
        orderNumber: acceptedOrder.orderNumber,
        estimatedReadyMinutes: input.estimatedReadyMinutes,
      },
      'Order accepted by store',
    );

    return { order: sanitizeOrder(acceptedOrder) };
  }

  async rejectOrder(
    user: AccessTokenPayload,
    orderId: string,
    input: RejectOrderInput,
  ): Promise<{ order: SanitizedOrder }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);
    const actorRole = this.resolveActorRole(user);
    const now = new Date();

    const rejectedOrder = await this.prisma.withStore(storeId, async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          storeId,
          status: 'PLACED',
        },
        data: {
          status: 'REJECTED',
          completedAt: now,
        },
      });

      if (updated.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id: orderId, storeId },
          select: { id: true, status: true },
        });
        if (!existing) {
          throw new NotFoundException({
            code: 'ORDER_NOT_FOUND',
            message: 'Order not found',
          });
        }
        throw new ConflictException({
          code: 'ORDER_ALREADY_HANDLED',
          currentStatus: existing.status,
          message: `Order has already been handled (current status: ${existing.status})`,
        });
      }

      const saved = await tx.order.findFirst({
        where: { id: orderId, storeId },
      });
      if (!saved) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: saved.id,
          storeId,
          fromStatus: 'PLACED',
          toStatus: 'REJECTED',
          actorUserId: user.sub,
          actorType: actorRole,
          reason: input.reason,
        },
      });

      return saved;
    });

    await this.cancelEscalationAndAlarm(storeId, rejectedOrder.id, 'REJECTED');

    const statusEvent: OrderStatusChangedEvent = {
      orderId: rejectedOrder.id,
      storeId,
      previousStatus: 'PLACED',
      status: 'REJECTED',
      totalPaise: rejectedOrder.totalPaise,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);

    appLogger.info(
      { storeId, orderId: rejectedOrder.id, orderNumber: rejectedOrder.orderNumber },
      'Order rejected by store',
    );

    return { order: sanitizeOrder(rejectedOrder) };
  }

  async editOrderItems(
    user: AccessTokenPayload,
    orderId: string,
    input: EditOrderItemsInput,
  ): Promise<{
    order: SanitizedOrder;
    items: OrderItem[];
    removedItems: OrderItemChangeSummary[];
    adjustedItems: OrderItemChangeSummary[];
  }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);
    const actorRole = this.resolveActorRole(user);
    const now = new Date();

    const seenIds = new Set<string>();
    for (const update of input.updates) {
      if (seenIds.has(update.orderItemId)) {
        throw new BadRequestException({
          code: 'DUPLICATE_ORDER_ITEM_UPDATE',
          message: `Duplicate update provided for orderItemId ${update.orderItemId}`,
        });
      }
      seenIds.add(update.orderItemId);
    }

    const result = await this.prisma.withStore(storeId, async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, storeId },
        include: {
          items: true,
          store: {
            select: {
              deliveryFeePaise: true,
              freeDeliveryAbovePaise: true,
            },
          },
        },
      });

      if (!order) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      if (!isEditableStatus(order.status)) {
        throw new ConflictException({
          code: 'ORDER_NOT_EDITABLE',
          currentStatus: order.status,
          message: `Order items can only be edited while ACCEPTED (current status: ${order.status})`,
        });
      }

      const itemById = new Map<string, OrderItem>(order.items.map((item) => [item.id, item]));
      const updatesToPersist: Array<{
        id: string;
        status: OrderItem['status'];
        quantity: number;
        lineTotalPaise: number;
      }> = [];
      const removedItems: OrderItemChangeSummary[] = [];
      const adjustedItems: OrderItemChangeSummary[] = [];

      for (const update of input.updates) {
        const existing = itemById.get(update.orderItemId);
        if (!existing) {
          throw new BadRequestException({
            code: 'ORDER_ITEM_NOT_FOUND',
            message: `Order item ${update.orderItemId} does not belong to this order`,
          });
        }

        if (update.status === 'UNAVAILABLE_REMOVED') {
          updatesToPersist.push({
            id: existing.id,
            status: 'UNAVAILABLE_REMOVED',
            quantity: 0,
            lineTotalPaise: 0,
          });
          removedItems.push({
            orderItemId: existing.id,
            nameEn: existing.nameSnapshotEn,
            quantity: 0,
            lineTotalPaise: 0,
          });
        } else if (update.status === 'QUANTITY_ADJUSTED') {
          if (update.quantity === undefined || update.quantity < 1) {
            throw new BadRequestException({
              code: 'INVALID_ITEM_QUANTITY',
              message:
                'QUANTITY_ADJUSTED requires a positive quantity; use UNAVAILABLE_REMOVED to remove an item',
            });
          }
          if (update.quantity > existing.quantity) {
            throw new BadRequestException({
              code: 'QUANTITY_INCREASE_NOT_ALLOWED',
              message: 'Cannot increase item quantity above the customer ordered quantity',
            });
          }
          const nextLineTotal = computeOrderLineTotalPaise(
            existing.unitPricePaise,
            update.quantity,
          );
          updatesToPersist.push({
            id: existing.id,
            status: 'QUANTITY_ADJUSTED',
            quantity: update.quantity,
            lineTotalPaise: nextLineTotal,
          });
          adjustedItems.push({
            orderItemId: existing.id,
            nameEn: existing.nameSnapshotEn,
            quantity: update.quantity,
            lineTotalPaise: nextLineTotal,
          });
        } else {
          const nextQty = update.quantity ?? existing.quantity;
          if (nextQty < 1 || nextQty > existing.quantity) {
            throw new BadRequestException({
              code: 'INVALID_ITEM_QUANTITY',
              message: 'Active item quantity must be between 1 and the current item quantity',
            });
          }
          const nextLineTotal = computeOrderLineTotalPaise(existing.unitPricePaise, nextQty);
          updatesToPersist.push({
            id: existing.id,
            status: 'ACTIVE',
            quantity: nextQty,
            lineTotalPaise: nextLineTotal,
          });
        }
      }

      const updateMap = new Map(updatesToPersist.map((u) => [u.id, u]));
      const mergedItems: OrderItem[] = order.items.map((existing) => {
        const patch = updateMap.get(existing.id);
        return patch ? { ...existing, ...patch } : existing;
      });

      const recalculated = recalculateOrderTotals(
        mergedItems,
        {
          deliveryFeePaise: order.store.deliveryFeePaise,
          freeDeliveryAbovePaise: order.store.freeDeliveryAbovePaise,
        },
        order.fulfillmentType,
      );

      if (recalculated.activeItemCount === 0) {
        throw new BadRequestException({
          code: 'ALL_ITEMS_REMOVED',
          message: 'Cannot remove all items from an order. Cancel the order instead.',
        });
      }

      for (const patch of updatesToPersist) {
        await tx.orderItem.update({
          where: { id: patch.id },
          data: {
            status: patch.status,
            quantity: patch.quantity,
            lineTotalPaise: patch.lineTotalPaise,
          },
        });
      }

      const orderUpdated = await tx.order.updateMany({
        where: { id: orderId, storeId, status: 'ACCEPTED' },
        data: {
          subtotalPaise: recalculated.subtotalPaise,
          deliveryFeePaise: recalculated.deliveryFeePaise,
          totalPaise: recalculated.totalPaise,
        },
      });

      if (orderUpdated.count === 0) {
        throw new ConflictException({
          code: 'ORDER_NOT_EDITABLE',
          message: 'Order status changed while editing items',
        });
      }

      const savedOrder = await tx.order.findFirst({
        where: { id: orderId, storeId },
      });
      if (!savedOrder) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: savedOrder.id,
          storeId,
          fromStatus: 'ACCEPTED',
          toStatus: 'ACCEPTED',
          actorUserId: user.sub,
          actorType: actorRole,
          reason: 'ORDER_ITEMS_UPDATED',
          metadataJson: {
            previousSubtotalPaise: order.subtotalPaise,
            newSubtotalPaise: recalculated.subtotalPaise,
            previousDeliveryFeePaise: order.deliveryFeePaise,
            newDeliveryFeePaise: recalculated.deliveryFeePaise,
            previousTotalPaise: order.totalPaise,
            newTotalPaise: recalculated.totalPaise,
            removedItemIds: removedItems.map((i) => i.orderItemId),
            adjustedItemIds: adjustedItems.map((i) => i.orderItemId),
          },
        },
      });

      return {
        savedOrder,
        mergedItems,
        removedItems,
        adjustedItems,
      };
    });

    const itemsEvent: OrderItemsUpdatedEvent = {
      orderId: result.savedOrder.id,
      storeId,
      removedItems: result.removedItems,
      adjustedItems: result.adjustedItems,
      newTotalPaise: result.savedOrder.totalPaise,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_ITEMS_UPDATED, itemsEvent);

    appLogger.info(
      {
        storeId,
        orderId: result.savedOrder.id,
        removedCount: result.removedItems.length,
        adjustedCount: result.adjustedItems.length,
        newTotalPaise: result.savedOrder.totalPaise,
      },
      'Order items updated and totals recalculated',
    );

    return {
      order: sanitizeOrder(result.savedOrder),
      items: result.mergedItems,
      removedItems: result.removedItems,
      adjustedItems: result.adjustedItems,
    };
  }

  async transitionOrderStatus(
    user: AccessTokenPayload,
    orderId: string,
    input: TransitionOrderStatusInput,
  ): Promise<{
    order: SanitizedOrder;
    deliveryLink?: { token: string; path: string; expiresAt: string };
  }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);
    const actorRole = this.resolveActorRole(user);
    const now = new Date();

    const result = await this.prisma.withStore(storeId, async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id: orderId, storeId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      try {
        assertTransition(existing.status, input.toStatus, actorRole, existing.fulfillmentType);
      } catch (err) {
        if (err instanceof InvalidOrderTransitionError) {
          throw new ConflictException({
            code: err.code,
            from: err.from,
            to: err.to,
            fulfillmentType: err.fulfillmentType,
            message: err.message,
          });
        }
        throw err;
      }

      let signedLink: ReturnType<typeof createSignedDeliveryToken> | undefined;
      const updateData: Prisma.OrderUpdateManyMutationInput = {
        status: input.toStatus,
      };

      if (input.toStatus === 'ACCEPTED') {
        updateData.acceptedAt = now;
      } else if (input.toStatus === 'OUT_FOR_DELIVERY') {
        signedLink = createSignedDeliveryToken(existing.id, now);
        updateData.deliveryHelperTokenHash = signedLink.tokenHash;
        updateData.deliveryLinkExpiresAt = signedLink.expiresAt;
      } else if (
        input.toStatus === 'DELIVERED' ||
        input.toStatus === 'CANCELLED' ||
        input.toStatus === 'REJECTED'
      ) {
        updateData.completedAt = now;
        updateData.deliveryHelperTokenHash = null;
        updateData.deliveryLinkExpiresAt = null;
      }

      const updated = await tx.order.updateMany({
        where: {
          id: existing.id,
          storeId,
          status: existing.status,
        },
        data: updateData,
      });

      if (updated.count === 0) {
        throw new ConflictException({
          code: 'ORDER_STATUS_CONFLICT',
          message: 'Order status changed concurrently; please refresh and retry',
        });
      }

      const saved = await tx.order.findFirst({
        where: { id: existing.id, storeId },
      });
      if (!saved) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: saved.id,
          storeId,
          fromStatus: existing.status,
          toStatus: input.toStatus,
          actorUserId: user.sub,
          actorType: actorRole,
          reason: input.reason ?? null,
          ...(signedLink
            ? {
                metadataJson: {
                  deliveryLinkExpiresAt: signedLink.expiresAt.toISOString(),
                },
              }
            : {}),
        },
      });

      return {
        previousStatus: existing.status,
        saved,
        signedLink,
      };
    });

    if (result.previousStatus === 'PLACED') {
      const cancelReason =
        input.toStatus === 'ACCEPTED'
          ? 'ACCEPTED'
          : input.toStatus === 'REJECTED'
            ? 'REJECTED'
            : 'CANCELLED';
      await this.cancelEscalationAndAlarm(storeId, result.saved.id, cancelReason);
    }

    const statusEvent: OrderStatusChangedEvent = {
      orderId: result.saved.id,
      storeId,
      previousStatus: result.previousStatus,
      status: result.saved.status,
      totalPaise: result.saved.totalPaise,
      estimatedReadyMinutes: result.saved.estimatedReadyMinutes ?? undefined,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);

    appLogger.info(
      {
        storeId,
        orderId: result.saved.id,
        fromStatus: result.previousStatus,
        toStatus: result.saved.status,
      },
      'Order status transitioned',
    );

    return {
      order: sanitizeOrder(result.saved),
      ...(result.signedLink
        ? {
            deliveryLink: {
              token: result.signedLink.token,
              path: result.signedLink.path,
              expiresAt: result.signedLink.expiresAt.toISOString(),
            },
          }
        : {}),
    };
  }

  async markPaymentReceived(
    user: AccessTokenPayload,
    orderId: string,
    input: MarkPaymentReceivedInput,
  ): Promise<{
    order: SanitizedOrder;
    paymentRecord?: Record<string, unknown>;
    alreadyConfirmed: boolean;
  }> {
    const storeId = this.requireStoreId(user);
    this.assertValidOrderId(orderId);
    const now = new Date();

    return this.prisma.withStore(storeId, async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id: orderId, storeId },
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: 'Order not found',
        });
      }

      if (
        existing.status === 'REJECTED' ||
        existing.status === 'DECLINED_TIMEOUT' ||
        existing.status === 'CANCELLED'
      ) {
        throw new ConflictException({
          code: 'PAYMENT_NOT_ALLOWED_FOR_STATUS',
          currentStatus: existing.status,
          message: `Cannot record payment for order in status ${existing.status}`,
        });
      }

      if (existing.paymentStatus === 'RECEIVED') {
        return {
          order: sanitizeOrder(existing),
          alreadyConfirmed: true,
        };
      }

      const method = input.method ?? existing.paymentMethod;
      const amountPaise = input.amountPaise ?? existing.totalPaise;

      const updated = await tx.order.updateMany({
        where: {
          id: existing.id,
          storeId,
          paymentStatus: 'PENDING',
        },
        data: {
          paymentStatus: 'RECEIVED',
          paymentMethod: method,
        },
      });

      if (updated.count === 0) {
        const reloaded = await tx.order.findFirst({ where: { id: existing.id, storeId } });
        return {
          order: sanitizeOrder(reloaded ?? existing),
          alreadyConfirmed: true,
        };
      }

      const paymentRecord = await tx.paymentRecord.create({
        data: {
          orderId: existing.id,
          storeId,
          method,
          amountPaise,
          status: 'RECEIVED',
          confirmedByUserId: user.sub,
          confirmedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          storeId,
          actorUserId: user.sub,
          actorType: 'OWNER',
          action: 'ORDER_PAYMENT_RECEIVED',
          entityType: 'Order',
          entityId: existing.id,
          beforeJson: { paymentStatus: 'PENDING', paymentMethod: existing.paymentMethod },
          afterJson: { paymentStatus: 'RECEIVED', paymentMethod: method, amountPaise },
        },
      });

      const savedOrder = await tx.order.findFirst({ where: { id: existing.id, storeId } });

      appLogger.info(
        { storeId, orderId: existing.id, method, amountPaise },
        'Order payment confirmed by owner',
      );

      return {
        order: sanitizeOrder(savedOrder ?? { ...existing, paymentStatus: 'RECEIVED', paymentMethod: method }),
        paymentRecord,
        alreadyConfirmed: false,
      };
    });
  }

  async getDailySummary(
    user: AccessTokenPayload,
    query: OwnerDailySummaryQuery,
  ): Promise<DailyOrderSummary> {
    const storeId = this.requireStoreId(user);
    const range = getIstDateRangeUtc(query.date);
    if (!range) {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: 'date must be a valid calendar date in YYYY-MM-DD format',
      });
    }

    return this.prisma.withStore(storeId, async (tx) => {
      const orders = await tx.order.findMany({
        where: {
          storeId,
          placedAt: {
            gte: range.startUtc,
            lt: range.endUtc,
          },
        },
        select: {
          status: true,
          totalPaise: true,
          paymentStatus: true,
        },
      });

      const summary: DailyOrderSummary = {
        dateIst: range.dateIst,
        totalOrders: orders.length,
        placedOrders: 0,
        acceptedOrders: 0,
        readyOrders: 0,
        outForDeliveryOrders: 0,
        deliveredOrders: 0,
        rejectedOrders: 0,
        declinedTimeoutOrders: 0,
        cancelledOrders: 0,
        grossSalesPaise: 0,
        deliveredSalesPaise: 0,
        confirmedPaymentsPaise: 0,
        pendingPaymentsCount: 0,
        pendingPaymentsPaise: 0,
      };

      for (const order of orders) {
        switch (order.status) {
          case 'PLACED':
            summary.placedOrders += 1;
            break;
          case 'ACCEPTED':
            summary.acceptedOrders += 1;
            break;
          case 'READY':
            summary.readyOrders += 1;
            break;
          case 'OUT_FOR_DELIVERY':
            summary.outForDeliveryOrders += 1;
            break;
          case 'DELIVERED':
            summary.deliveredOrders += 1;
            summary.deliveredSalesPaise += order.totalPaise;
            break;
          case 'REJECTED':
            summary.rejectedOrders += 1;
            break;
          case 'DECLINED_TIMEOUT':
            summary.declinedTimeoutOrders += 1;
            break;
          case 'CANCELLED':
            summary.cancelledOrders += 1;
            break;
        }

        const isActiveOrCompleted =
          order.status === 'PLACED' ||
          order.status === 'ACCEPTED' ||
          order.status === 'READY' ||
          order.status === 'OUT_FOR_DELIVERY' ||
          order.status === 'DELIVERED';

        if (isActiveOrCompleted) {
          summary.grossSalesPaise += order.totalPaise;
          if (order.paymentStatus === 'RECEIVED') {
            summary.confirmedPaymentsPaise += order.totalPaise;
          } else {
            summary.pendingPaymentsCount += 1;
            summary.pendingPaymentsPaise += order.totalPaise;
          }
        }
      }

      return summary;
    });
  }

  async getDeliveryLinkDetails(rawToken: string): Promise<DeliveryHelperOrderView> {
    const trimmed = rawToken.trim();
    if (!trimmed || trimmed.length > 256) {
      throw new NotFoundException({
        code: 'DELIVERY_LINK_INVALID',
        message: 'Delivery link is invalid or no longer active',
      });
    }

    const tokenHash = hashDeliveryToken(trimmed);
    const now = new Date();

    const order = await this.prisma.withSystem(async (tx) => {
      return tx.order.findFirst({
        where: { deliveryHelperTokenHash: tokenHash },
        include: {
          store: { select: { name: true, phone: true } },
          customer: { select: { name: true, phone: true } },
          items: true,
        },
      });
    });

    if (!order || !verifySignedDeliveryToken(trimmed, order.id, order.deliveryLinkExpiresAt)) {
      throw new NotFoundException({
        code: 'DELIVERY_LINK_INVALID',
        message: 'Delivery link is invalid or no longer active',
      });
    }

    if (!order.deliveryLinkExpiresAt || order.deliveryLinkExpiresAt.getTime() <= now.getTime()) {
      throw new GoneException({
        code: 'DELIVERY_LINK_EXPIRED',
        message: 'This delivery link has expired',
      });
    }

    if (order.status !== 'OUT_FOR_DELIVERY') {
      throw new GoneException({
        code: 'DELIVERY_LINK_INVALIDATED',
        message: 'This delivery link is no longer active for this order',
      });
    }

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      storeName: order.store.name,
      storePhoneMasked: maskPhone(order.store.phone),
      customerName: order.customer.name,
      customerPhoneMasked: maskPhone(order.customer.phone),
      addressSnapshot: order.addressSnapshotJson,
      customerNote: order.customerNote,
      items: order.items
        .filter((item) => item.status !== 'UNAVAILABLE_REMOVED')
        .map((item) => ({
          id: item.id,
          nameEn: item.nameSnapshotEn,
          nameKn: item.nameSnapshotKn,
          quantity: item.quantity,
          weightGrams: item.weightGrams,
          lineTotalPaise: item.lineTotalPaise,
        })),
      subtotalPaise: order.subtotalPaise,
      deliveryFeePaise: order.deliveryFeePaise,
      totalPaise: order.totalPaise,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      amountToCollectPaise: order.paymentStatus === 'RECEIVED' ? 0 : order.totalPaise,
      expiresAt: order.deliveryLinkExpiresAt.toISOString(),
    };
  }

  async completeDeliveryByHelper(
    rawToken: string,
    input: DeliveryHelperDeliverInput,
  ): Promise<{
    orderId: string;
    orderNumber: string;
    status: OrderStatus;
    paymentStatus: Order['paymentStatus'];
    completedAt: string;
  }> {
    const trimmed = rawToken.trim();
    if (!trimmed || trimmed.length > 256) {
      throw new NotFoundException({
        code: 'DELIVERY_LINK_INVALID',
        message: 'Delivery link is invalid or no longer active',
      });
    }

    const tokenHash = hashDeliveryToken(trimmed);
    const now = new Date();

    const lookup = await this.prisma.withSystem(async (tx) => {
      return tx.order.findFirst({
        where: { deliveryHelperTokenHash: tokenHash },
        select: {
          id: true,
          orderNumber: true,
          storeId: true,
          status: true,
          fulfillmentType: true,
          totalPaise: true,
          paymentMethod: true,
          paymentStatus: true,
          deliveryLinkExpiresAt: true,
        },
      });
    });

    if (!lookup || !verifySignedDeliveryToken(trimmed, lookup.id, lookup.deliveryLinkExpiresAt)) {
      throw new NotFoundException({
        code: 'DELIVERY_LINK_INVALID',
        message: 'Delivery link is invalid or no longer active',
      });
    }

    if (!lookup.deliveryLinkExpiresAt || lookup.deliveryLinkExpiresAt.getTime() <= now.getTime()) {
      throw new GoneException({
        code: 'DELIVERY_LINK_EXPIRED',
        message: 'This delivery link has expired',
      });
    }

    if (lookup.status !== 'OUT_FOR_DELIVERY') {
      throw new GoneException({
        code: 'DELIVERY_LINK_INVALIDATED',
        message: 'This delivery link is no longer active for this order',
      });
    }

    try {
      assertTransition(lookup.status, 'DELIVERED', 'DELIVERY_HELPER', lookup.fulfillmentType);
    } catch (err) {
      if (err instanceof InvalidOrderTransitionError) {
        throw new ConflictException({
          code: err.code,
          message: err.message,
        });
      }
      throw err;
    }

    const markPaid = Boolean(input.paymentReceived && lookup.paymentStatus === 'PENDING');
    const resolvedMethod = input.paymentMethod ?? lookup.paymentMethod;

    const finalPaymentStatus = await this.prisma.withStore(lookup.storeId, async (tx) => {
      // Atomic single-use invalidation: consumes tokenHash and transitions OUT_FOR_DELIVERY -> DELIVERED
      const updated = await tx.order.updateMany({
        where: {
          id: lookup.id,
          storeId: lookup.storeId,
          status: 'OUT_FOR_DELIVERY',
          deliveryHelperTokenHash: tokenHash,
        },
        data: {
          status: 'DELIVERED',
          completedAt: now,
          deliveryHelperTokenHash: null,
          deliveryLinkExpiresAt: null,
          ...(markPaid
            ? {
                paymentStatus: 'RECEIVED',
                paymentMethod: resolvedMethod,
              }
            : {}),
        },
      });

      if (updated.count === 0) {
        throw new GoneException({
          code: 'DELIVERY_LINK_INVALIDATED',
          message: 'Delivery link has already been used or invalidated',
        });
      }

      if (markPaid) {
        await tx.paymentRecord.create({
          data: {
            orderId: lookup.id,
            storeId: lookup.storeId,
            method: resolvedMethod,
            amountPaise: lookup.totalPaise,
            status: 'RECEIVED',
            confirmedAt: now,
          },
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: lookup.id,
          storeId: lookup.storeId,
          fromStatus: 'OUT_FOR_DELIVERY',
          toStatus: 'DELIVERED',
          actorType: 'DELIVERY_HELPER',
          reason: 'Marked delivered via delivery helper link',
          metadataJson: {
            paymentReceived: markPaid,
          },
        },
      });

      return markPaid ? ('RECEIVED' as const) : lookup.paymentStatus;
    });

    const statusEvent: OrderStatusChangedEvent = {
      orderId: lookup.id,
      storeId: lookup.storeId,
      previousStatus: 'OUT_FOR_DELIVERY',
      status: 'DELIVERED',
      totalPaise: lookup.totalPaise,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);

    appLogger.info(
      { storeId: lookup.storeId, orderId: lookup.id, paymentReceived: markPaid },
      'Order marked delivered via delivery helper link',
    );

    return {
      orderId: lookup.id,
      orderNumber: lookup.orderNumber,
      status: 'DELIVERED',
      paymentStatus: finalPaymentStatus,
      completedAt: now.toISOString(),
    };
  }
}
