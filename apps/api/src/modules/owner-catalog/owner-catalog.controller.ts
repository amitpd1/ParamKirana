import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  BulkAddCatalogSchema,
  CreateCustomItemSchema,
  OwnerCatalogItemsQuerySchema,
  OwnerMasterCatalogQuerySchema,
  UpdateStoreProductSchema,
} from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard, Roles } from '../../common/auth/auth.guard';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type BulkAddCatalogInput,
  type CreateCustomItemInput,
  type OwnerCatalogItemsQuery,
  OwnerCatalogService,
  type OwnerMasterCatalogQuery,
  type UpdateStoreProductInput,
} from './owner-catalog.service';

@Controller('api/v1/owner')
@UseGuards(JwtAuthGuard)
@Roles('OWNER', 'STAFF', 'ADMIN')
export class OwnerCatalogController {
  constructor(private readonly ownerCatalogService: OwnerCatalogService) {}

  @Get('master-catalog')
  async listMasterCatalog(
    @CurrentUser() user: AccessTokenPayload,
    @Query(new ZodValidationPipe(OwnerMasterCatalogQuerySchema)) query: OwnerMasterCatalogQuery,
  ): Promise<Record<string, unknown>> {
    return this.ownerCatalogService.listMasterCatalog(user, query);
  }

  @Post('catalog/bulk-add')
  async bulkAddFromMaster(
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(BulkAddCatalogSchema)) body: BulkAddCatalogInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerCatalogService.bulkAddFromMaster(user, body);
  }

  @Get('catalog/items')
  async listStoreItems(
    @CurrentUser() user: AccessTokenPayload,
    @Query(new ZodValidationPipe(OwnerCatalogItemsQuerySchema)) query: OwnerCatalogItemsQuery,
  ): Promise<Record<string, unknown>> {
    return this.ownerCatalogService.listStoreItems(user, query);
  }

  @Patch('catalog/items/:storeProductId')
  async updateStoreItem(
    @CurrentUser() user: AccessTokenPayload,
    @Param('storeProductId') storeProductId: string,
    @Body(new ZodValidationPipe(UpdateStoreProductSchema)) body: UpdateStoreProductInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerCatalogService.updateStoreItem(user, storeProductId, body);
  }

  @Post('catalog/custom-item')
  async createCustomItem(
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(CreateCustomItemSchema)) body: CreateCustomItemInput,
  ): Promise<Record<string, unknown>> {
    return this.ownerCatalogService.createCustomItem(user, body);
  }
}
