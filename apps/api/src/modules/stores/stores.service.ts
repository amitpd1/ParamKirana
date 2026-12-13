import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { type Prisma, type Store } from '@paramkirana/db';
import {
  type CreateStoreSchema,
  DEFAULT_STORE_HOURS,
  type StoreHours,
  StoreHoursSchema,
  type UpdateStoreSchema,
  type UserRole,
  maskPhone,
} from '@paramkirana/shared';
import type { z } from 'zod';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
  type StoredImageResult,
} from '../../adapters/interfaces';
import { type AccessTokenPayload, JwtTokenService } from '../../common/auth/jwt.service';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { appLogger } from '../../common/logger';
import {
  type TodayStoreSummary,
  computeTodayStoreSummary,
} from '../../common/order-summary.util';
import { PrismaService } from '../../common/prisma.service';
import { buildCandidateSlug, getIstTodayRangeUtc, slugifyStoreName } from './slug.util';

export type CreateStoreInput = z.infer<typeof CreateStoreSchema>;
export type UpdateStoreInput = z.infer<typeof UpdateStoreSchema>;

export interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}

export type { TodayStoreSummary };

export interface OwnerStoreOverview {
  store: Store;
  featureFlags: Record<string, unknown>;
  todaySummary: TodayStoreSummary;
}

export interface CreateStoreResult {
  store: Store;
  accessToken: string;
}

/** The only store fields the AI agent gateway is allowed to change. */
export interface StoreOperatingSettingsPatch {
  isOpenNow?: boolean;
  hoursJson?: StoreHours;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_SLUG_ATTEMPTS = 25;

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtTokenService,
    private readonly featureFlags: FeatureFlagResolverService,
    @Inject(STORAGE_PROVIDER) private readonly storageProvider: StorageProvider,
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

  private async resolveUniqueSlug(tx: Prisma.TransactionClient, storeName: string): Promise<string> {
    const baseSlug = slugifyStoreName(storeName);

    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
      const candidate = buildCandidateSlug(baseSlug, attempt);
      const existing = await tx.store.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!existing) {
        return candidate;
      }
    }

    throw new ConflictException({
      code: 'SLUG_GENERATION_EXHAUSTED',
      message: 'Could not generate a unique store URL slug. Please try a different shop name.',
    });
  }

  async createStore(
    user: AccessTokenPayload,
    input: CreateStoreInput,
  ): Promise<CreateStoreResult> {
    const autoApproveFlag = await this.featureFlags.resolveBooleanFlag(
      'auto_approve_stores',
      undefined,
      input.city,
      false,
    );
    const devAutoApprove =
      (process.env['NODE_ENV'] === 'development' || process.env['NODE_ENV'] === 'test') &&
      process.env['AUTO_APPROVE_STORES'] === 'true';
    const initialStatus = autoApproveFlag || devAutoApprove ? 'LIVE' : 'PENDING_VERIFICATION';

    const deliveryPincodes =
      input.deliveryPincodes.length > 0
        ? input.deliveryPincodes
        : input.supportsDelivery
          ? [input.pincode]
          : [];

    const hoursJson = input.hoursJson ?? DEFAULT_STORE_HOURS;

    const { store, nextRole } = await this.prisma.withSystem(async (tx) => {
      const ownerRecord = await tx.user.findUnique({
        where: { id: user.sub },
        select: { id: true, phone: true, role: true, deletedAt: true },
      });

      if (!ownerRecord || ownerRecord.deletedAt) {
        throw new UnauthorizedException('User account not found');
      }

      const existingStore = await tx.store.findFirst({
        where: { ownerUserId: user.sub },
        select: { id: true, slug: true },
      });

      if (existingStore) {
        throw new ConflictException({
          code: 'STORE_ALREADY_EXISTS',
          message: 'This account already owns a store',
          storeId: existingStore.id,
        });
      }

      const slug = await this.resolveUniqueSlug(tx, input.name);

      const createdStore = await tx.store.create({
        data: {
          slug,
          vertical: input.vertical,
          name: input.name,
          tagline: input.tagline ?? null,
          logoUrl: input.logoUrl ?? null,
          bannerUrl: input.bannerUrl ?? null,
          themePaletteKey: input.themePaletteKey,
          ownerUserId: ownerRecord.id,
          phone: ownerRecord.phone,
          whatsappNumber: input.whatsappNumber ?? ownerRecord.phone,
          whatsappOptIn: input.whatsappOptIn,
          addressLine: input.addressLine,
          landmark: input.landmark ?? null,
          city: input.city,
          pincode: input.pincode,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          fssaiNumber: input.fssaiNumber ?? null,
          upiId: input.upiId ?? null,
          upiPayeeName: input.upiPayeeName ?? null,
          status: initialStatus,
          isOpenNow: true,
          hoursJson: hoursJson as Prisma.InputJsonValue,
          supportsPickup: input.supportsPickup,
          supportsDelivery: input.supportsDelivery,
          deliveryPincodes,
          minOrderPaise: input.minOrderPaise,
          deliveryFeePaise: input.deliveryFeePaise,
          freeDeliveryAbovePaise: input.freeDeliveryAbovePaise ?? null,
          defaultLanguage: input.defaultLanguage,
        },
      });

      let resolvedRole: UserRole = ownerRecord.role;
      if (ownerRecord.role === 'CUSTOMER') {
        await tx.user.update({
          where: { id: ownerRecord.id },
          data: { role: 'OWNER' },
        });
        resolvedRole = 'OWNER';
      }

      await tx.auditLog.create({
        data: {
          storeId: createdStore.id,
          actorUserId: ownerRecord.id,
          actorType: 'OWNER',
          action: 'STORE_CREATED',
          entityType: 'Store',
          entityId: createdStore.id,
          afterJson: {
            slug: createdStore.slug,
            name: createdStore.name,
            vertical: createdStore.vertical,
            city: createdStore.city,
            pincode: createdStore.pincode,
            status: createdStore.status,
          },
        },
      });

      appLogger.info(
        {
          storeId: createdStore.id,
          slug: createdStore.slug,
          status: createdStore.status,
          ownerPhoneMasked: maskPhone(ownerRecord.phone),
        },
        'Store created by owner',
      );

      return { store: createdStore, nextRole: resolvedRole };
    });

    const accessToken = await this.jwtService.signAccessToken({
      sub: user.sub,
      role: nextRole,
      deviceId: user.deviceId,
      storeId: store.id,
    });

    return { store, accessToken };
  }

  async getOwnerStore(user: AccessTokenPayload): Promise<OwnerStoreOverview> {
    const storeId = this.requireStoreId(user);
    const { dateIst, startUtc, endUtc } = getIstTodayRangeUtc();

    const { store, todaySummary } = await this.prisma.withStore(storeId, async (tx) => {
      const foundStore = await tx.store.findUnique({
        where: { id: storeId },
      });

      if (!foundStore) {
        throw new NotFoundException({
          code: 'STORE_NOT_FOUND',
          message: 'Store not found',
        });
      }

      if (user.role === 'OWNER' && foundStore.ownerUserId !== user.sub) {
        throw new ForbiddenException({
          code: 'STORE_ACCESS_DENIED',
          message: 'You do not have access to this store',
        });
      }

      const todayOrders = await tx.order.findMany({
        where: {
          storeId,
          placedAt: {
            gte: startUtc,
            lt: endUtc,
          },
        },
        select: {
          status: true,
          totalPaise: true,
          paymentStatus: true,
        },
      });

      const summary = computeTodayStoreSummary(dateIst, todayOrders);

      return { store: foundStore, todaySummary: summary };
    });

    const featureFlags = await this.featureFlags.resolveAllForStore(store.id, store.city);

    return {
      store,
      featureFlags,
      todaySummary,
    };
  }

  async updateOwnerStore(
    user: AccessTokenPayload,
    input: UpdateStoreInput,
  ): Promise<{ store: Store }> {
    const storeId = this.requireStoreId(user);

    const updatedStore = await this.prisma.withStore(storeId, async (tx) => {
      const before = await tx.store.findUnique({
        where: { id: storeId },
      });

      if (!before) {
        throw new NotFoundException({
          code: 'STORE_NOT_FOUND',
          message: 'Store not found',
        });
      }

      if (user.role === 'OWNER' && before.ownerUserId !== user.sub) {
        throw new ForbiddenException({
          code: 'STORE_ACCESS_DENIED',
          message: 'You do not have access to this store',
        });
      }

      const updateData: Prisma.StoreUpdateInput = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.tagline !== undefined ? { tagline: input.tagline } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
        ...(input.bannerUrl !== undefined ? { bannerUrl: input.bannerUrl } : {}),
        ...(input.themePaletteKey !== undefined ? { themePaletteKey: input.themePaletteKey } : {}),
        ...(input.whatsappNumber !== undefined ? { whatsappNumber: input.whatsappNumber } : {}),
        ...(input.whatsappOptIn !== undefined ? { whatsappOptIn: input.whatsappOptIn } : {}),
        ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
        ...(input.landmark !== undefined ? { landmark: input.landmark } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
        ...(input.lat !== undefined ? { lat: input.lat } : {}),
        ...(input.lng !== undefined ? { lng: input.lng } : {}),
        ...(input.fssaiNumber !== undefined ? { fssaiNumber: input.fssaiNumber } : {}),
        ...(input.upiId !== undefined ? { upiId: input.upiId } : {}),
        ...(input.upiPayeeName !== undefined ? { upiPayeeName: input.upiPayeeName } : {}),
        ...(input.isOpenNow !== undefined ? { isOpenNow: input.isOpenNow } : {}),
        ...(input.hoursJson !== undefined
          ? { hoursJson: input.hoursJson as Prisma.InputJsonValue }
          : {}),
        ...(input.supportsPickup !== undefined ? { supportsPickup: input.supportsPickup } : {}),
        ...(input.supportsDelivery !== undefined
          ? { supportsDelivery: input.supportsDelivery }
          : {}),
        ...(input.deliveryPincodes !== undefined
          ? { deliveryPincodes: input.deliveryPincodes }
          : {}),
        ...(input.minOrderPaise !== undefined ? { minOrderPaise: input.minOrderPaise } : {}),
        ...(input.deliveryFeePaise !== undefined
          ? { deliveryFeePaise: input.deliveryFeePaise }
          : {}),
        ...(input.freeDeliveryAbovePaise !== undefined
          ? { freeDeliveryAbovePaise: input.freeDeliveryAbovePaise }
          : {}),
        ...(input.defaultLanguage !== undefined ? { defaultLanguage: input.defaultLanguage } : {}),
      };

      const after = await tx.store.update({
        where: { id: storeId },
        data: updateData,
      });

      await tx.auditLog.create({
        data: {
          storeId,
          actorUserId: user.sub,
          actorType: 'OWNER',
          action: 'STORE_UPDATED',
          entityType: 'Store',
          entityId: storeId,
          beforeJson: {
            name: before.name,
            isOpenNow: before.isOpenNow,
            upiId: before.upiId,
            fssaiNumber: before.fssaiNumber,
            deliveryFeePaise: before.deliveryFeePaise,
            minOrderPaise: before.minOrderPaise,
          },
          afterJson: {
            name: after.name,
            isOpenNow: after.isOpenNow,
            upiId: after.upiId,
            fssaiNumber: after.fssaiNumber,
            deliveryFeePaise: after.deliveryFeePaise,
            minOrderPaise: after.minOrderPaise,
          },
        },
      });

      return after;
    });

    appLogger.info(
      {
        storeId,
        updatedFields: Object.keys(input),
      },
      'Store settings updated',
    );

    return { store: updatedStore };
  }

  /*
   * Transaction-level building blocks shared with the AI agent gateway. They run
   * inside a caller-owned `withStore` transaction and do not write audit rows.
   */

  async findStoreInTx(tx: Prisma.TransactionClient, storeId: string): Promise<Store> {
    const store = await tx.store.findUnique({ where: { id: storeId } });
    if (!store) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }
    return store;
  }

  async applyOperatingSettingsInTx(
    tx: Prisma.TransactionClient,
    storeId: string,
    patch: StoreOperatingSettingsPatch,
  ): Promise<Store> {
    const updateData: Prisma.StoreUpdateInput = {};
    if (patch.isOpenNow !== undefined) {
      updateData.isOpenNow = patch.isOpenNow;
    }
    if (patch.hoursJson !== undefined) {
      const parsed = StoreHoursSchema.safeParse(patch.hoursJson);
      if (!parsed.success) {
        throw new BadRequestException({
          code: 'INVALID_STORE_HOURS',
          message: 'Store hours are invalid.',
          details: parsed.error.flatten().fieldErrors,
        });
      }
      updateData.hoursJson = parsed.data as Prisma.InputJsonValue;
    }

    return tx.store.update({
      where: { id: storeId },
      data: updateData,
    });
  }

  async uploadCatalogImage(
    user: AccessTokenPayload,
    file: UploadedImageFile | undefined,
  ): Promise<StoredImageResult> {
    const storeId = this.requireStoreId(user);

    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'IMAGE_REQUIRED',
        message: 'An image file is required in the "file" field',
      });
    }

    if (file.size > MAX_IMAGE_BYTES || file.buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException({
        code: 'IMAGE_TOO_LARGE',
        message: 'Image must be 5 MB or smaller',
      });
    }

    try {
      return await this.storageProvider.saveSanitizedImage(file.buffer, `stores/${storeId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unsupported image format';
      throw new BadRequestException({
        code: 'INVALID_IMAGE_FORMAT',
        message,
      });
    }
  }
}
