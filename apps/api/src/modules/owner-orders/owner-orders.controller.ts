import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  AcceptOrderSchema,
  EditOrderItemsSchema,
  MarkPaymentReceivedSchema,
  OwnerDailySummaryQuerySchema,
  OwnerOrdersQuerySchema,
  RejectOrderSchema,
  TransitionOrderStatusSchema,
} from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard, Roles } from '../../common/auth/auth.guard';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type AcceptOrderInput,
  type EditOrderItemsInput,
  type MarkPaymentReceivedInput,
  type OwnerDailySummaryQuery,
  type OwnerOrdersQuery,
  OwnerOrdersService,
  type RejectOrderInput,
  type TransitionOrderStatusInput,
} from './owner-orders.service';

@Controller('api/v1/owner')
@UseGuards(JwtAuthGuard)
@Roles('OWNER', 'STAFF', 'ADMIN')
export class OwnerOrdersController {
  constructor(private readonly ownerOrdersService: OwnerOrdersService) {}

  @Get('orders')
  async listOrders(
    @CurrentUser() user: AccessTokenPayload,
    @Query(new ZodValidationPipe(OwnerOrdersQuerySchema)) query: OwnerOrdersQuery,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.listOrders(user, query);
  }

  @Get('orders/:orderId')
  async getOrderDetail(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.getOrderDetail(user, orderId);
  }

  @Post('orders/:orderId/accept')
  @HttpCode(HttpStatus.OK)
  async acceptOrder(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(AcceptOrderSchema)) body: AcceptOrderInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.acceptOrder(user, orderId, body);
  }

  @Post('orders/:orderId/reject')
  @HttpCode(HttpStatus.OK)
  async rejectOrder(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(RejectOrderSchema)) body: RejectOrderInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.rejectOrder(user, orderId, body);
  }

  @Patch('orders/:orderId/items')
  async editOrderItems(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(EditOrderItemsSchema)) body: EditOrderItemsInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.editOrderItems(user, orderId, body);
  }

  @Post('orders/:orderId/status')
  @HttpCode(HttpStatus.OK)
  async transitionOrderStatus(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(TransitionOrderStatusSchema)) body: TransitionOrderStatusInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.transitionOrderStatus(user, orderId, body);
  }

  @Post('orders/:orderId/payment-received')
  @HttpCode(HttpStatus.OK)
  async markPaymentReceived(
    @CurrentUser() user: AccessTokenPayload,
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(MarkPaymentReceivedSchema)) body: MarkPaymentReceivedInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.markPaymentReceived(user, orderId, body);
  }

  @Get('summary/daily')
  async getDailySummary(
    @CurrentUser() user: AccessTokenPayload,
    @Query(new ZodValidationPipe(OwnerDailySummaryQuerySchema)) query: OwnerDailySummaryQuery,
  ): Promise<Record<string, unknown>> {
    const summary = await this.ownerOrdersService.getDailySummary(user, query);
    return { ...summary };
  }
}
