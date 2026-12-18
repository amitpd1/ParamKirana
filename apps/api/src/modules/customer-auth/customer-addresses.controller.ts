import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateCustomerAddressInput,
  CreateCustomerAddressSchema,
} from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard } from '../../common/auth/auth.guard';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CustomerAddressesService,
  type CustomerAddressView,
} from './customer-addresses.service';

@Controller('api/v1/customer/addresses')
@UseGuards(JwtAuthGuard)
export class CustomerAddressesController {
  constructor(private readonly addressesService: CustomerAddressesService) {}

  @Get()
  async listAddresses(
    @CurrentUser() actor: AccessTokenPayload,
  ): Promise<{ addresses: CustomerAddressView[] }> {
    return this.addressesService.listAddresses(actor);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createAddress(
    @CurrentUser() actor: AccessTokenPayload,
    @Body(new ZodValidationPipe(CreateCustomerAddressSchema)) body: CreateCustomerAddressInput,
  ): Promise<{ address: CustomerAddressView }> {
    return this.addressesService.createAddress(actor, body);
  }

  @Delete(':addressId')
  async deleteAddress(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('addressId') addressId: string,
  ): Promise<{ deleted: true; addressId: string }> {
    return this.addressesService.deleteAddress(actor, addressId);
  }
}
