import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CreateStoreSchema, UpdateStoreSchema } from '@paramkirana/shared';
import { CurrentUser, JwtAuthGuard, Roles } from '../../common/auth/auth.guard';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  type CreateStoreInput,
  StoresService,
  type UpdateStoreInput,
  type UploadedImageFile,
} from './stores.service';

@Controller('api/v1/owner')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post('stores')
  @UseGuards(JwtAuthGuard)
  async createStore(
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(CreateStoreSchema)) body: CreateStoreInput,
  ) {
    return this.storesService.createStore(user, body);
  }

  @Get('store')
  @UseGuards(JwtAuthGuard)
  @Roles('OWNER', 'STAFF', 'ADMIN')
  async getOwnerStore(@CurrentUser() user: AccessTokenPayload) {
    return this.storesService.getOwnerStore(user);
  }

  @Patch('store')
  @UseGuards(JwtAuthGuard)
  @Roles('OWNER', 'STAFF', 'ADMIN')
  async updateOwnerStore(
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(UpdateStoreSchema)) body: UpdateStoreInput,
  ) {
    return this.storesService.updateOwnerStore(user, body);
  }

  @Post('catalog/upload-image')
  @UseGuards(JwtAuthGuard)
  @Roles('OWNER', 'STAFF', 'ADMIN')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadCatalogImage(
    @CurrentUser() user: AccessTokenPayload,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    return this.storesService.uploadCatalogImage(user, file);
  }
}
