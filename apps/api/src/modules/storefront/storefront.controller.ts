import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  type StorefrontCatalogQuery,
  StorefrontCatalogQuerySchema,
  type StoresByPincodeQuery,
  StoresByPincodeQuerySchema,
} from '@paramkirana/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type PincodeStoreCard,
  type StorefrontCatalogResponse,
  type StorefrontManifestResponse,
  type StorefrontProfileResponse,
  StorefrontService,
} from './storefront.service';

@Controller('api/v1')
export class StorefrontController {
  constructor(private readonly storefrontService: StorefrontService) {}

  @Get('stores/by-pincode')
  async findStoresByPincode(
    @Query(new ZodValidationPipe(StoresByPincodeQuerySchema)) query: StoresByPincodeQuery,
  ): Promise<{ pincode: string; stores: PincodeStoreCard[] }> {
    return this.storefrontService.findStoresByPincode(query.pincode);
  }

  @Get('storefront/:slug')
  async getStorefrontProfile(@Param('slug') slug: string): Promise<StorefrontProfileResponse> {
    return this.storefrontService.getStorefrontProfile(slug);
  }

  @Get('storefront/:slug/catalog')
  async getStorefrontCatalog(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(StorefrontCatalogQuerySchema)) query: StorefrontCatalogQuery,
  ): Promise<StorefrontCatalogResponse> {
    return this.storefrontService.getStorefrontCatalog(slug, query);
  }

  @Get('storefront/:slug/manifest')
  @Header('Content-Type', 'application/manifest+json; charset=utf-8')
  async getStorefrontManifest(@Param('slug') slug: string): Promise<StorefrontManifestResponse> {
    return this.storefrontService.getStorefrontManifest(slug);
  }
}
