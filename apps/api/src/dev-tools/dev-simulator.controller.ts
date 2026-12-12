import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  FulfillmentTypeSchema,
  IndianPhoneSchema,
  OrderStatusSchema,
  assertTransition,
} from '@paramkirana/shared';
import { z } from 'zod';
import { OtpSecurityService } from '../common/auth/otp.service';
import { isDevToolsEnabled } from '../common/env-security';
import { PrismaService } from '../common/prisma.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DOMAIN_EVENTS } from '../events/domain-events';

const SimulateCustomerOrderSchema = z.object({
  storeSlug: z.string().default('ravi-stores'),
  fulfillmentType: FulfillmentTypeSchema.default('PICKUP'),
});

const SimulateOwnerActionSchema = z.object({
  orderId: z.string().uuid(),
  toStatus: OrderStatusSchema,
  estimatedReadyMinutes: z.number().int().min(5).max(120).optional(),
  reason: z.string().optional(),
});

/**
 * Mounted ONLY when NODE_ENV is 'development' or 'test' AND ENABLE_DEV_TOOLS === 'true'.
 * Allows Dev A and Dev B to test end-to-end flows independently without running each other's apps.
 */
@Controller('api/v1/dev')
export class DevSimulatorController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpSecurity: OtpSecurityService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private assertDevToolsEnabled(): void {
    if (!isDevToolsEnabled()) {
      throw new NotFoundException();
    }
  }

  @Get('last-otp')
  getLastOtp(@Query('phone') rawPhone: string) {
    this.assertDevToolsEnabled();
    const parsed = IndianPhoneSchema.safeParse(rawPhone);
    if (!parsed.success) {
      throw new BadRequestException('Provide a valid Indian phone number');
    }
    const code = this.otpSecurity.getDevLastOtp(parsed.data);
    if (!code) {
      throw new NotFoundException('No recent dev OTP found');
    }
    return { code };
  }

  @Post('simulate-customer-order')
  async simulateCustomerOrder(
    @Body(new ZodValidationPipe(SimulateCustomerOrderSchema))
    body: ReturnType<typeof SimulateCustomerOrderSchema.parse>,
  ) {
    this.assertDevToolsEnabled();
    const result = await this.prisma.withSystem(async (tx) => {
      const store = await tx.store.findUnique({ where: { slug: body.storeSlug } });
      if (!store) throw new NotFoundException(`Store '${body.storeSlug}' not found`);

      const customer = await tx.user.findUnique({ where: { phone: '+919000000010' } });
      if (!customer) throw new NotFoundException('Demo customer not seeded');

      const item = await tx.storeProduct.findFirst({
        where: { storeId: store.id, inStock: true },
        include: { masterProduct: true },
      });
      if (!item) throw new NotFoundException('Store has no in-stock items');

      const orderNumber = `PK-DEV-${Date.now().toString().slice(-6)}`;
      const order = await tx.order.create({
        data: {
          orderNumber,
          storeId: store.id,
          customerUserId: customer.id,
          status: 'PLACED',
          fulfillmentType: body.fulfillmentType,
          paymentMethod: 'CASH',
          subtotalPaise: item.pricePaise,
          deliveryFeePaise: 0,
          totalPaise: item.pricePaise,
          pickupCode: body.fulfillmentType === 'PICKUP' ? '4821' : null,
          items: {
            create: {
              storeId: store.id,
              storeProductId: item.id,
              nameSnapshotEn: item.masterProduct?.nameEn ?? item.customNameEn ?? 'Staple Item',
              nameSnapshotKn: item.masterProduct?.nameKn ?? item.customNameKn,
              unitPricePaise: item.pricePaise,
              quantity: 1,
              lineTotalPaise: item.pricePaise,
            },
          },
          events: {
            create: {
              storeId: store.id,
              toStatus: 'PLACED',
              actorUserId: customer.id,
              actorType: 'CUSTOMER',
            },
          },
        },
      });

      return { order, store };
    });

    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_PLACED, {
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      storeId: result.store.id,
      totalPaise: result.order.totalPaise,
      itemCount: 1,
      fulfillmentType: result.order.fulfillmentType,
      placedAt: result.order.placedAt.toISOString(),
    });

    return { simulated: true, orderId: result.order.id, orderNumber: result.order.orderNumber };
  }

  @Post('simulate-owner-action')
  async simulateOwnerAction(
    @Body(new ZodValidationPipe(SimulateOwnerActionSchema))
    body: ReturnType<typeof SimulateOwnerActionSchema.parse>,
  ) {
    this.assertDevToolsEnabled();
    const updated = await this.prisma.withSystem(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: body.orderId } });
      if (!order) throw new NotFoundException('Order not found');

      assertTransition(order.status, body.toStatus, 'OWNER', order.fulfillmentType);

      const saved = await tx.order.update({
        where: { id: order.id },
        data: {
          status: body.toStatus,
          ...(body.toStatus === 'ACCEPTED'
            ? {
                acceptedAt: new Date(),
                estimatedReadyMinutes: body.estimatedReadyMinutes ?? 20,
              }
            : {}),
          ...(body.toStatus === 'DELIVERED' ? { completedAt: new Date() } : {}),
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          storeId: order.storeId,
          fromStatus: order.status,
          toStatus: body.toStatus,
          actorType: 'OWNER',
          reason: body.reason ?? 'Simulated owner action',
        },
      });

      return { previousStatus: order.status, saved };
    });

    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, {
      orderId: updated.saved.id,
      storeId: updated.saved.storeId,
      previousStatus: updated.previousStatus,
      status: updated.saved.status,
      totalPaise: updated.saved.totalPaise,
      estimatedReadyMinutes: updated.saved.estimatedReadyMinutes ?? undefined,
      updatedAt: new Date().toISOString(),
    });

    return { simulated: true, status: updated.saved.status };
  }
}
