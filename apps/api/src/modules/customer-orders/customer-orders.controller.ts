import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CancelOrderInput,
  CancelOrderSchema,
  type CustomerOrdersQuery,
  CustomerOrdersQuerySchema,
  type PlaceOrderInput,
  PlaceOrderSchema,
} from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard } from '../../common/auth/auth.guard';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type CustomerOrderDetailView,
  CustomerOrdersService,
  type ReorderResult,
} from './customer-orders.service';

@Controller('api/v1')
@UseGuards(JwtAuthGuard)
export class CustomerOrdersController {
  constructor(private readonly ordersService: CustomerOrdersService) {}

  @Post('storefront/:slug/orders')
  @HttpCode(HttpStatus.CREATED)
  async placeOrder(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(PlaceOrderSchema)) body: PlaceOrderInput,
  ): Promise<{ order: CustomerOrderDetailView }> {
    return this.ordersService.placeOrder(actor, slug, body);
  }

  @Get('customer/orders')
  async listCustomerOrders(
    @CurrentUser() actor: AccessTokenPayload,
    @Query(new ZodValidationPipe(CustomerOrdersQuerySchema)) query: CustomerOrdersQuery,
  ) {
    return this.ordersService.listCustomerOrders(actor, query);
  }

  @Get('customer/orders/:orderId')
  async getCustomerOrderDetail(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('orderId') orderId: string,
  ): Promise<{ order: CustomerOrderDetailView }> {
    return this.ordersService.getCustomerOrderDetail(actor, orderId);
  }

  @Post('customer/orders/:orderId/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelOrder(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(CancelOrderSchema)) body: CancelOrderInput,
  ): Promise<{ orderId: string; status: 'CANCELLED'; cancelledAt: string }> {
    return this.ordersService.cancelOrder(actor, orderId, body);
  }

  @Post('customer/orders/:orderId/reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('orderId') orderId: string,
  ): Promise<ReorderResult> {
    return this.ordersService.reorderFromPastOrder(actor, orderId);
  }
}
