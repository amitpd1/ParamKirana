import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CreateStoreSchema,
  DEFAULT_STORE_HOURS,
  RegisterDeviceTokenSchema,
  UpdateStoreSchema,
} from '@paramkirana/shared';
import sharp from 'sharp';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { LocalStorageProvider } from '../../adapters/local-storage.provider';
import { type AccessTokenPayload, JwtTokenService } from '../../common/auth/jwt.service';
import { OtpSecurityService } from '../../common/auth/otp.service';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { PrismaService } from '../../common/prisma.service';
import { OwnerAuthService } from '../owner-auth/owner-auth.service';
import { StoresService } from './stores.service';

describe('B-01 OwnerAuthService & StoresService (unit)', () => {
  const jwtService = new JwtTokenService('unit-test-secret-at-least-32-bytes-long-999', 900);
  const otpSecurity = new OtpSecurityService();

  it('upserts device token and metadata via OwnerAuthService', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const create = vi.fn().mockResolvedValue({ id: 'sess-1' });
    const mockPrisma = {
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          refreshSession: { updateMany, create },
        }),
    } as unknown as PrismaService;

    const service = new OwnerAuthService(mockPrisma, otpSecurity);
    const input = RegisterDeviceTokenSchema.parse({
      deviceId: 'android-xiaomi-01',
      fcmToken: 'fcm_test_token_1234567890',
      platform: 'ANDROID',
      ramMb: 4096,
      androidApiLevel: 33,
      abi: 'arm64-v8a',
      manufacturer: 'Xiaomi',
    });

    const result = await service.registerDeviceToken(
      { sub: randomUUID(), role: 'OWNER', deviceId: 'android-xiaomi-01' },
      input,
    );

    expect(result).toEqual({
      registered: true,
      deviceId: 'android-xiaomi-01',
      platform: 'ANDROID',
      updatedSessions: 1,
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('creates store with collision-safe slug, default hours, PENDING_VERIFICATION status, and fresh JWT', async () => {
    const userId = randomUUID();
    const storeId = randomUUID();
    const existingSlugs = new Set(['ravi-kirana']);

    const mockTx = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: userId,
          phone: '+919800001111',
          role: 'CUSTOMER',
          deletedAt: null,
        }),
        update: vi.fn().mockResolvedValue({ id: userId, role: 'OWNER' }),
      },
      store: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { slug: string } }) =>
          existingSlugs.has(where.slug) ? { id: 'existing-id' } : null,
        ),
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: storeId,
          ...data,
        })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const mockPrisma = {
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;

    const mockFlags = {
      resolveBooleanFlag: vi.fn().mockResolvedValue(false),
      resolveAllForStore: vi.fn().mockResolvedValue({ ai_assistant_enabled: false }),
    } as unknown as FeatureFlagResolverService;

    const mockStorage = {
      saveSanitizedImage: vi.fn(),
    };

    const service = new StoresService(mockPrisma, jwtService, mockFlags, mockStorage);
    const input = CreateStoreSchema.parse({
      name: 'Ravi Kirana',
      addressLine: '12th Main, Indiranagar',
      city: 'Bengaluru',
      pincode: '560038',
      upiId: 'ravi@upi',
      fssaiNumber: '11223344556677',
    });

    const result = await service.createStore(
      { sub: userId, role: 'CUSTOMER', deviceId: 'dev-1' },
      input,
    );

    expect(result.store.slug).toBe('ravi-kirana-2');
    expect(result.store.status).toBe('PENDING_VERIFICATION');
    expect(result.store.deliveryPincodes).toEqual(['560038']);
    expect(result.store.hoursJson).toEqual(DEFAULT_STORE_HOURS);

    const decoded = await jwtService.verifyAccessToken(result.accessToken);
    expect(decoded.role).toBe('OWNER');
    expect(decoded.storeId).toBe(storeId);
  });

  it('rejects duplicate store creation for an owner who already owns a store', async () => {
    const userId = randomUUID();
    const mockTx = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: userId,
          phone: '+919800001112',
          role: 'OWNER',
          deletedAt: null,
        }),
      },
      store: {
        findFirst: vi.fn().mockResolvedValue({ id: randomUUID(), slug: 'existing-shop' }),
      },
    };
    const mockPrisma = {
      withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    } as unknown as PrismaService;
    const mockFlags = {
      resolveBooleanFlag: vi.fn().mockResolvedValue(false),
    } as unknown as FeatureFlagResolverService;

    const service = new StoresService(mockPrisma, jwtService, mockFlags, {
      saveSanitizedImage: vi.fn(),
    });
    const input = CreateStoreSchema.parse({
      name: 'Second Shop',
      addressLine: 'MG Road',
      city: 'Bengaluru',
      pincode: '560001',
    });

    await expect(
      service.createStore({ sub: userId, role: 'OWNER', deviceId: 'dev-1' }, input),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('blocks access to getOwnerStore and updateOwnerStore when owner does not match store ownerUserId', async () => {
    const ownerA = randomUUID();
    const ownerB = randomUUID();
    const storeB = randomUUID();

    const mockPrisma = {
      withStore: async <T>(_storeId: string, fn: (tx: unknown) => Promise<T>) =>
        fn({
          store: {
            findUnique: vi.fn().mockResolvedValue({
              id: storeB,
              ownerUserId: ownerB,
              name: 'Store B',
              city: 'Bengaluru',
            }),
          },
        }),
    } as unknown as PrismaService;

    const mockFlags = {
      resolveAllForStore: vi.fn().mockResolvedValue({ ai_assistant_enabled: false }),
    } as unknown as FeatureFlagResolverService;

    const service = new StoresService(mockPrisma, jwtService, mockFlags, {
      saveSanitizedImage: vi.fn(),
    });

    const forgedTokenPayload: AccessTokenPayload = {
      sub: ownerA,
      role: 'OWNER',
      deviceId: 'dev-a',
      storeId: storeB,
    };

    await expect(service.getOwnerStore(forgedTokenPayload)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.updateOwnerStore(forgedTokenPayload, UpdateStoreSchema.parse({ isOpenNow: false })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sanitizes valid uploaded images via LocalStorageProvider and rejects invalid files', async () => {
    const testDir = join(tmpdir(), `pk-b01-upload-${Date.now()}`);
    const storage = new LocalStorageProvider(testDir, '/uploads');
    const mockPrisma = {} as PrismaService;
    const mockFlags = {} as FeatureFlagResolverService;
    const service = new StoresService(mockPrisma, jwtService, mockFlags, storage);

    const owner: AccessTokenPayload = {
      sub: randomUUID(),
      role: 'OWNER',
      deviceId: 'dev-1',
      storeId: randomUUID(),
    };

    try {
      const pngBuffer = await sharp({
        create: { width: 400, height: 400, channels: 3, background: { r: 20, g: 160, b: 90 } },
      })
        .png()
        .toBuffer();

      const uploaded = await service.uploadCatalogImage(owner, {
        buffer: pngBuffer,
        mimetype: 'image/png',
        size: pngBuffer.length,
        originalname: 'shop.png',
      });

      expect(uploaded.thumbUrl).toMatch(/-200\.webp$/);
      expect(uploaded.cardUrl).toMatch(/-600\.webp$/);

      await expect(service.uploadCatalogImage(owner, undefined)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      const fakeBuffer = Buffer.from('not-an-image');
      await expect(
        service.uploadCatalogImage(owner, {
          buffer: fakeBuffer,
          mimetype: 'image/png',
          size: fakeBuffer.length,
          originalname: 'fake.png',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      await rm(testDir, { recursive: true, force: true });
    }
  });
});

const hasDb = Boolean(process.env['DATABASE_URL']);
if (process.env['CI'] === 'true' && !hasDb) {
  throw new Error('DATABASE_URL must be set in CI to run B-01 live RLS isolation tests.');
}

describe.skipIf(!hasDb)('B-01 Live PostgreSQL Integration & Cross-Store RLS Isolation', () => {
  const prisma = new PrismaService();
  const jwtService = new JwtTokenService('ci-integration-secret-at-least-32-bytes-001', 900);
  const otpSecurity = new OtpSecurityService();
  const featureFlags = new FeatureFlagResolverService(prisma);
  const storageDir = join(tmpdir(), `pk-b01-int-${Date.now()}`);
  const storage = new LocalStorageProvider(storageDir, '/uploads');
  const ownerAuthService = new OwnerAuthService(prisma, otpSecurity);
  const storesService = new StoresService(prisma, jwtService, featureFlags, storage);

  const createdUserIds: string[] = [];
  const createdStoreIds: string[] = [];

  afterAll(async () => {
    try {
      await prisma.withSystem(async (tx) => {
        if (createdStoreIds.length > 0) {
          await tx.auditLog.deleteMany({ where: { storeId: { in: createdStoreIds } } });
          await tx.order.deleteMany({ where: { storeId: { in: createdStoreIds } } });
          await tx.store.deleteMany({ where: { id: { in: createdStoreIds } } });
        }
        if (createdUserIds.length > 0) {
          await tx.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
      });
    } finally {
      await prisma.client.$disconnect();
      await rm(storageDir, { recursive: true, force: true });
    }
  });

  it('enforces unique slug generation, device registration, store update, and strict cross-store RLS isolation', async () => {
    const suffix = String(Date.now()).slice(-6);
    const phoneA = `+919901${suffix}`;
    const phoneB = `+919902${suffix}`;
    const phoneCustomer = `+919903${suffix}`;

    const [userA, userB, customer] = await prisma.withSystem(async (tx) => {
      const a = await tx.user.create({
        data: { phone: phoneA, name: 'Owner A', role: 'CUSTOMER', isAgeVerified18: true },
      });
      const b = await tx.user.create({
        data: { phone: phoneB, name: 'Owner B', role: 'CUSTOMER', isAgeVerified18: true },
      });
      const c = await tx.user.create({
        data: { phone: phoneCustomer, name: 'Customer C', role: 'CUSTOMER', isAgeVerified18: true },
      });
      return [a, b, c] as const;
    });
    createdUserIds.push(userA.id, userB.id, customer.id);

    // 1. Register Owner A's Android device token & hardware profile
    const deviceRes = await ownerAuthService.registerDeviceToken(
      { sub: userA.id, role: 'CUSTOMER', deviceId: `dev-a-${suffix}` },
      RegisterDeviceTokenSchema.parse({
        deviceId: `dev-a-${suffix}`,
        fcmToken: `fcm-token-owner-a-${suffix}`,
        platform: 'ANDROID',
        ramMb: 4096,
        androidApiLevel: 33,
        abi: 'arm64-v8a',
        manufacturer: 'Xiaomi',
      }),
    );
    expect(deviceRes.registered).toBe(true);

    // 2. Both owners create stores with the exact same name -> unique collision-suffixed slugs
    const sharedShopName = `Sri Ganesh Kirana ${suffix}`;
    const storeInput = CreateStoreSchema.parse({
      name: sharedShopName,
      addressLine: '10th Cross, Malleswaram',
      city: 'Bengaluru',
      pincode: '560003',
      fssaiNumber: '11223344556677',
      upiId: 'ganesh@upi',
    });

    const createdA = await storesService.createStore(
      { sub: userA.id, role: 'CUSTOMER', deviceId: `dev-a-${suffix}` },
      storeInput,
    );
    const createdB = await storesService.createStore(
      { sub: userB.id, role: 'CUSTOMER', deviceId: `dev-b-${suffix}` },
      storeInput,
    );
    createdStoreIds.push(createdA.store.id, createdB.store.id);

    expect(createdA.store.slug).not.toBe(createdB.store.slug);
    expect(createdB.store.slug).toBe(`${createdA.store.slug}-2`);

    const tokenPayloadA = await jwtService.verifyAccessToken(createdA.accessToken);
    const tokenPayloadB = await jwtService.verifyAccessToken(createdB.accessToken);
    expect(tokenPayloadA.role).toBe('OWNER');
    expect(tokenPayloadA.storeId).toBe(createdA.store.id);

    // 3. Seed an order in Store B today -> Owner A's GET /owner/store MUST NOT see Store B's order in KPIs
    await prisma.withStore(createdB.store.id, (tx) =>
      tx.order.create({
        data: {
          orderNumber: `PK-TEST-B-${suffix}`,
          storeId: createdB.store.id,
          customerUserId: customer.id,
          status: 'PLACED',
          fulfillmentType: 'PICKUP',
          paymentMethod: 'CASH',
          paymentStatus: 'PENDING',
          subtotalPaise: 50000,
          deliveryFeePaise: 0,
          totalPaise: 50000,
        },
      }),
    );

    const overviewA = await storesService.getOwnerStore(tokenPayloadA);
    expect(overviewA.store.id).toBe(createdA.store.id);
    expect(overviewA.todaySummary.totalOrders).toBe(0);
    expect(overviewA.todaySummary.grossSalesPaise).toBe(0);
    expect(overviewA.featureFlags['ai_assistant_enabled']).toBe(false);

    const overviewB = await storesService.getOwnerStore(tokenPayloadB);
    expect(overviewB.store.id).toBe(createdB.store.id);
    expect(overviewB.todaySummary.totalOrders).toBe(1);
    expect(overviewB.todaySummary.pendingOrders).toBe(1);
    expect(overviewB.todaySummary.grossSalesPaise).toBe(0);

    // 4. Owner A updates Store A -> succeeds and writes AuditLog inside RLS context
    const updatedA = await storesService.updateOwnerStore(
      tokenPayloadA,
      UpdateStoreSchema.parse({
        isOpenNow: false,
        deliveryFeePaise: 2500,
        upiId: 'ganesh-updated@upi',
      }),
    );
    expect(updatedA.store.isOpenNow).toBe(false);
    expect(updatedA.store.deliveryFeePaise).toBe(2500);
    expect(updatedA.store.upiId).toBe('ganesh-updated@upi');

    // 5. Cross-store isolation: Owner A with forged storeId = Store B CANNOT read or modify Store B
    const forgedOwnerAForStoreB: AccessTokenPayload = {
      sub: userA.id,
      role: 'OWNER',
      deviceId: `dev-a-${suffix}`,
      storeId: createdB.store.id,
    };

    await expect(storesService.getOwnerStore(forgedOwnerAForStoreB)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      storesService.updateOwnerStore(
        forgedOwnerAForStoreB,
        UpdateStoreSchema.parse({ name: 'Hacked Store B', isOpenNow: false }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Verify Store B is completely untouched
    const verifyB = await storesService.getOwnerStore(tokenPayloadB);
    expect(verifyB.store.name).toBe(sharedShopName);
    expect(verifyB.store.isOpenNow).toBe(true);
  });
});
