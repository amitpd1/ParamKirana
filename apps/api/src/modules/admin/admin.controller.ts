import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminAuditLogsQuery,
  AdminAuditLogsQuerySchema,
  type AdminCustomItemsQuery,
  AdminCustomItemsQuerySchema,
  type AdminImportMasterCatalogInput,
  AdminImportMasterCatalogSchema,
  type AdminMasterCatalogQuery,
  AdminMasterCatalogQuerySchema,
  type AdminOrdersMonitorQuery,
  AdminOrdersMonitorQuerySchema,
  type AdminReviewCustomItemInput,
  AdminReviewCustomItemSchema,
  type AdminStoresQuery,
  AdminStoresQuerySchema,
  type AdminUpdateMasterProductInput,
  AdminUpdateMasterProductSchema,
  type AdminUpdateStoreStatusInput,
  AdminUpdateStoreStatusSchema,
  type UpdateFeatureFlagInput,
  UpdateFeatureFlagSchema,
} from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard, Roles } from '../../common/auth/auth.guard';
import type { AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AdminService } from './admin.service';

@Controller('api/v1/admin')
@UseGuards(JwtAuthGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stores')
  async listStores(
    @Query(new ZodValidationPipe(AdminStoresQuerySchema)) query: AdminStoresQuery,
  ) {
    return this.adminService.listStores(query);
  }

  @Patch('stores/:id/status')
  async updateStoreStatus(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('id') storeId: string,
    @Body(new ZodValidationPipe(AdminUpdateStoreStatusSchema)) body: AdminUpdateStoreStatusInput,
  ) {
    return this.adminService.updateStoreStatus(actor, storeId, body);
  }

  @Post('master-catalog/import')
  @HttpCode(HttpStatus.OK)
  async importMasterCatalog(
    @CurrentUser() actor: AccessTokenPayload,
    @Body(new ZodValidationPipe(AdminImportMasterCatalogSchema)) body: AdminImportMasterCatalogInput,
  ) {
    return this.adminService.importMasterCatalog(actor, body);
  }

  @Get('master-catalog')
  async listMasterCatalog(
    @Query(new ZodValidationPipe(AdminMasterCatalogQuerySchema)) query: AdminMasterCatalogQuery,
  ) {
    return this.adminService.listMasterCatalog(query);
  }

  @Patch('master-catalog/:id')
  async updateMasterProduct(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('id') productId: string,
    @Body(new ZodValidationPipe(AdminUpdateMasterProductSchema))
    body: AdminUpdateMasterProductInput,
  ) {
    return this.adminService.updateMasterProduct(actor, productId, body);
  }

  @Get('custom-items')
  async listCustomItemsForReview(
    @Query(new ZodValidationPipe(AdminCustomItemsQuerySchema)) query: AdminCustomItemsQuery,
  ) {
    return this.adminService.listCustomItemsForReview(query);
  }

  @Post('custom-items/:storeProductId/review')
  @HttpCode(HttpStatus.OK)
  async reviewCustomItem(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('storeProductId') storeProductId: string,
    @Body(new ZodValidationPipe(AdminReviewCustomItemSchema)) body: AdminReviewCustomItemInput,
  ) {
    return this.adminService.reviewCustomItem(actor, storeProductId, body);
  }

  @Get('feature-flags')
  async listFeatureFlags() {
    return this.adminService.listFeatureFlags();
  }

  @Get('feature-flags/:key')
  async getFeatureFlag(@Param('key') key: string) {
    return this.adminService.getFeatureFlag(key);
  }

  @Put('feature-flags/:key')
  async updateFeatureFlag(
    @CurrentUser() actor: AccessTokenPayload,
    @Param('key') key: string,
    @Body(new ZodValidationPipe(UpdateFeatureFlagSchema)) body: UpdateFeatureFlagInput,
  ) {
    return this.adminService.updateFeatureFlag(actor, key, body);
  }

  @Get('orders/monitor')
  async monitorOrders(
    @Query(new ZodValidationPipe(AdminOrdersMonitorQuerySchema)) query: AdminOrdersMonitorQuery,
  ) {
    return this.adminService.monitorOrders(query);
  }

  @Get('audit-logs')
  async listAuditLogs(
    @Query(new ZodValidationPipe(AdminAuditLogsQuerySchema)) query: AdminAuditLogsQuery,
  ) {
    return this.adminService.listAuditLogs(query);
  }
}
