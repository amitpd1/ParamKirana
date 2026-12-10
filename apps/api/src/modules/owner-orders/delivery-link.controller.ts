import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { DeliveryHelperDeliverSchema } from '@paramkirana/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type DeliveryHelperDeliverInput,
  OwnerOrdersService,
} from './owner-orders.service';

/**
 * Public token-scoped Delivery Helper API.
 * No owner JWT required: access is strictly scoped to a single OUT_FOR_DELIVERY order
 * via HMAC-signed, SHA-256 hash-verified, 24h expiring, single-use token.
 */
@Controller('api/v1/delivery-link')
export class DeliveryLinkController {
  constructor(private readonly ownerOrdersService: OwnerOrdersService) {}

  @Get(':token')
  async getDeliveryLinkDetails(@Param('token') token: string): Promise<Record<string, unknown>> {
    const view = await this.ownerOrdersService.getDeliveryLinkDetails(token);
    return { ...view };
  }

  @Post(':token/delivered')
  @HttpCode(HttpStatus.OK)
  async completeDeliveryByHelper(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(DeliveryHelperDeliverSchema)) body: DeliveryHelperDeliverInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerOrdersService.completeDeliveryByHelper(token, body);
  }
}
