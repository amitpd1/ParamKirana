import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  AdminAuditLogsQuerySchema,
  AdminImportMasterCatalogSchema,
  AdminOrdersMonitorQuerySchema,
  AdminReviewCustomItemSchema,
  AdminUpdateStoreStatusSchema,
  UpdateFeatureFlagSchema,
  type UserRole,
} from '@paramkirana/shared';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../../common/auth/auth.guard';
import { type AccessTokenPayload, JwtTokenService } from '../../common/auth/jwt.service';
import type { PrismaService } from '../../common/prisma.service';
import { DOMAIN_EVENTS, type StoreFlagsUpdatedEvent } from '../../events/domain-events';
import { InMemoryFeatureFlagCacheAdapter } from '../feature-flags/feature-flag-cache.adapter';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

interface MockAdminStore {
  id: string;
  slug: string;
  name: string;
  vertical: 'GROCERY' | 'HARDWARE' | 'STATIONERY';
  fssaiNumber: string | null;
  status: 'DRAFT' | 'PENDING_VERIFICATION' | 'LIVE' | 'SUSPENDED';
  isOpenNow: boolean;
  city: string;
  pincode: string;
  addressLine: string;
  phone: string;
  upiId: string | null;
  upiPayeeName: string | null;
  logoUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockAdminFlag {
  id: string;
  key: string;
  description: string;
  defaultValue: unknown;
  killSwitch: boolean;
  updatedAt: Date;
  overrides: Array<{
    id: string;
    flagId: string;
    scopeType: 'CITY' | 'STORE';
    scopeId: string;
    value: unknown;
    updatedAt: Date;
  }>;
}

function createAdminHarness() {
  const adminActor: AccessTokenPayload = {
    sub: randomUUID(),
    role: 'ADMIN',
    deviceId: 'admin-web-1',
  };

  const foodStoreWithoutFssai: MockAdminStore = {
    id: randomUUID(),
    slug: 'no-fssai-grocery',
    name: 'No FSSAI Grocery',
    vertical: 'GROCERY',
    fssaiNumber: null,
    status: 'PENDING_VERIFICATION',
    isOpenNow: true,
    city: 'Bengaluru',
    pincode: '560003',
    addressLine: '1st Main',
    phone: '+919876543210',
    upiId: null,
    upiPayeeName: null,
    logoUrl: null,
    createdAt: new Date('2026-12-10T00:00:00Z'),
    updatedAt: new Date('2026-12-10T00:00:00Z'),
  };

  const foodStoreWithFssai: MockAdminStore = {
    ...foodStoreWithoutFssai,
    id: randomUUID(),
    slug: 'ravi-stores',
    name: 'Ravi Kirana Stores',
    fssaiNumber: '11223344556677',
  };

  const hardwareStore: MockAdminStore = {
    ...foodStoreWithoutFssai,
    id: randomUUID(),
    slug: 'kumar-hardware',
    name: 'Kumar Hardware',
    vertical: 'HARDWARE',
    fssaiNumber: null,
  };

  const stores = new Map<string, MockAdminStore>([
    [foodStoreWithoutFssai.id, foodStoreWithoutFssai],
    [foodStoreWithFssai.id, foodStoreWithFssai],
    [hardwareStore.id, hardwareStore],
  ]);

  const catStaples = {
    id: randomUUID(),
    slug: 'staples-grains',
    nameEn: 'Atta, Rice & Dal',
    nameKn: 'ಹಿಟ್ಟು, ಅಕ್ಕಿ ಮತ್ತು ಬೇಳೆ',
    isRestricted: false,
  };

  const masterProducts: Array<Record<string, unknown> & { id: string; barcodes: string[] }> = [];
  const auditLogs: Array<Record<string, unknown> & { id: string; createdAt: Date }> = [];

  const flags = new Map<string, MockAdminFlag>([
    [
      'ai_assistant_enabled',
      {
        id: randomUUID(),
        key: 'ai_assistant_enabled',
        description: 'On-device AI assistant kill switch',
        defaultValue: false,
        killSwitch: false,
        updatedAt: new Date(),
        overrides: [],
      },
    ],
    [
      'order_escalation_config',
      {
        id: randomUUID(),
        key: 'order_escalation_config',
        description: 'Escalation timings',
        defaultValue: { stepsSec: [0, 60, 120, 180, 300] },
        killSwitch: false,
        updatedAt: new Date(),
        overrides: [],
      },
    ],
  ]);

  const customItemId = randomUUID();
  const customItem = {
    id: customItemId,
    storeId: foodStoreWithFssai.id,
    masterProductId: null as string | null,
    customNameEn: 'Homemade Mysuru Pak',
    customNameKn: 'ಮೈಸೂರು ಪಾಕ್',
    customImageUrl: null,
    categoryId: catStaples.id,
    pricePaise: 12_000,
    mrpPaise: 12_000,
    unitType: 'PACKED' as const,
    inStock: true,
    reviewStatus: 'PENDING_REVIEW' as 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED',
    updatedAt: new Date(),
    store: { id: foodStoreWithFssai.id, vertical: 'GROCERY' as const },
    category: catStaples,
  };

  const nowMs = Date.parse('2026-12-18T06:00:00Z');
  const mockOrders = [
    {
      id: randomUUID(),
      orderNumber: 'PK-20261218-000001',
      storeId: foodStoreWithFssai.id,
      status: 'PLACED' as const,
      fulfillmentType: 'PICKUP' as const,
      paymentMethod: 'CASH' as const,
      paymentStatus: 'PENDING' as const,
      totalPaise: 15_000,
      placedAt: new Date(nowMs - 180 * 1000), // 3 minutes ago -> STUCK!
      acceptedAt: null,
      completedAt: null,
      store: { id: foodStoreWithFssai.id, slug: 'ravi-stores', name: 'Ravi Kirana Stores', city: 'Bengaluru' },
      customer: { id: randomUUID(), name: 'Asha', phone: '+919876543210' },
      _count: { items: 3 },
    },
    {
      id: randomUUID(),
      orderNumber: 'PK-20261218-000002',
      storeId: foodStoreWithFssai.id,
      status: 'PLACED' as const,
      fulfillmentType: 'DELIVERY' as const,
      paymentMethod: 'UPI_DIRECT' as const,
      paymentStatus: 'PENDING' as const,
      totalPaise: 25_000,
      placedAt: new Date(nowMs - 45 * 1000), // 45s ago -> fresh
      acceptedAt: null,
      completedAt: null,
      store: { id: foodStoreWithFssai.id, slug: 'ravi-stores', name: 'Ravi Kirana Stores', city: 'Bengaluru' },
      customer: { id: randomUUID(), name: 'Raj', phone: '+919811223344' },
      _count: { items: 2 },
    },
  ];

  const prisma = {
    withSystem: vi.fn(async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        store: {
          findUnique: vi.fn(async (args: { where: { id: string } }) => stores.get(args.where.id) ?? null),
          findMany: vi.fn(
            async (args?: {
              where?: {
                OR?: Array<{
                  city?: { equals: string; mode?: string };
                  id?: { in: string[] };
                }>;
                id?: { in: string[] };
              };
            }) => {
              const all = Array.from(stores.values());
              const where = args?.where;
              if (!where) {
                return all;
              }
              if (where.id?.in) {
                return all.filter((s) => where.id!.in.includes(s.id));
              }
              if (where.OR) {
                return all.filter((s) =>
                  where.OR!.some((clause) => {
                    if (clause.city) {
                      return s.city.toLowerCase() === clause.city.equals.toLowerCase();
                    }
                    if (clause.id?.in) {
                      return clause.id.in.includes(s.id);
                    }
                    return false;
                  }),
                );
              }
              return all;
            },
          ),
          update: vi.fn(async (args: { where: { id: string }; data: Partial<MockAdminStore> }) => {
            const existing = stores.get(args.where.id)!;
            Object.assign(existing, args.data, { updatedAt: new Date() });
            return existing;
          }),
        },
        masterCategory: {
          findMany: vi.fn(async () => [catStaples]),
        },
        masterProduct: {
          findFirst: vi.fn(
            async (args: {
              where: {
                OR?: Array<Record<string, unknown>>;
                categoryId?: string;
                brand?: string;
                nameEn?: string;
                packSizeLabel?: string;
              };
            }) => {
              return (
                masterProducts.find((mp) => {
                  if (args.where.brand && mp['brand'] === args.where.brand && mp['nameEn'] === args.where.nameEn) {
                    return true;
                  }
                  return false;
                }) ?? null
              );
            },
          ),
          create: vi.fn(async (args: { data: Record<string, unknown> }) => {
            const row = {
              ...args.data,
              id: randomUUID(),
              barcodes: (args.data['barcodes'] as string[] | undefined) ?? [],
            };
            masterProducts.push(row);
            return row;
          }),
          update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
            const existing = masterProducts.find((mp) => mp.id === args.where.id)!;
            Object.assign(existing, args.data);
            return existing;
          }),
        },
        storeProduct: {
          findUnique: vi.fn(async (args: { where: { id: string } }) =>
            args.where.id === customItem.id ? customItem : null,
          ),
          update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
            Object.assign(customItem, args.data, { updatedAt: new Date() });
            return customItem;
          }),
        },
        featureFlag: {
          findMany: vi.fn(async () => Array.from(flags.values())),
          findUnique: vi.fn(async (args: { where: { id?: string; key?: string } }) => {
            if (args.where.key) {
              return flags.get(args.where.key) ?? null;
            }
            return Array.from(flags.values()).find((f) => f.id === args.where.id) ?? null;
          }),
          update: vi.fn(async (args: { where: { id: string }; data: Partial<MockAdminFlag> }) => {
            const existing = Array.from(flags.values()).find((f) => f.id === args.where.id)!;
            Object.assign(existing, args.data, { updatedAt: new Date() });
            return existing;
          }),
        },
        featureFlagOverride: {
          upsert: vi.fn(
            async (args: {
              where: { flagId_scopeType_scopeId: { flagId: string; scopeType: 'CITY' | 'STORE'; scopeId: string } };
              update: { value: unknown };
              create: { flagId: string; scopeType: 'CITY' | 'STORE'; scopeId: string; value: unknown };
            }) => {
              const flag = Array.from(flags.values()).find(
                (f) => f.id === args.where.flagId_scopeType_scopeId.flagId,
              )!;
              const existing = flag.overrides.find(
                (o) =>
                  o.scopeType === args.where.flagId_scopeType_scopeId.scopeType &&
                  o.scopeId === args.where.flagId_scopeType_scopeId.scopeId,
              );
              if (existing) {
                existing.value = args.update.value;
                existing.updatedAt = new Date();
                return existing;
              }
              const created = {
                id: randomUUID(),
                ...args.create,
                updatedAt: new Date(),
              };
              flag.overrides.push(created);
              return created;
            },
          ),
          deleteMany: vi.fn(
            async (args: {
              where: {
                flagId: string;
                scopeType: 'CITY' | 'STORE';
                scopeId: string | { equals: string; mode?: string };
                NOT?: { scopeId: string };
              };
            }) => {
              const flag = Array.from(flags.values()).find((f) => f.id === args.where.flagId);
              if (!flag) {
                return { count: 0 };
              }
              const beforeLen = flag.overrides.length;
              flag.overrides = flag.overrides.filter((o) => {
                if (o.scopeType !== args.where.scopeType) {
                  return true;
                }
                const matchesScope =
                  typeof args.where.scopeId === 'string'
                    ? o.scopeId === args.where.scopeId
                    : o.scopeId.toLowerCase() === args.where.scopeId.equals.toLowerCase();
                if (!matchesScope) {
                  return true;
                }
                if (args.where.NOT && o.scopeId === args.where.NOT.scopeId) {
                  return true;
                }
                return false;
              });
              return { count: beforeLen - flag.overrides.length };
            },
          ),
        },
        order: {
          findMany: vi.fn(
            async (args?: {
              where?: {
                status?: string;
                storeId?: string;
                placedAt?: { lt: Date };
              };
              orderBy?: Array<Record<string, 'asc' | 'desc'>>;
              take?: number;
            }) => {
              let result = [...mockOrders];
              if (args?.where?.status) {
                result = result.filter((o) => o.status === args.where!.status);
              }
              if (args?.where?.storeId) {
                result = result.filter((o) => o.storeId === args.where!.storeId);
              }
              if (args?.where?.placedAt?.lt) {
                const cutoffMs = args.where.placedAt.lt.getTime();
                result = result.filter((o) => o.placedAt.getTime() < cutoffMs);
              }
              const placedOrder = args?.orderBy?.[0]?.['placedAt'] ?? 'desc';
              result.sort((a, b) =>
                placedOrder === 'asc'
                  ? a.placedAt.getTime() - b.placedAt.getTime()
                  : b.placedAt.getTime() - a.placedAt.getTime(),
              );
              if (args?.take !== undefined) {
                result = result.slice(0, args.take);
              }
              return result;
            },
          ),
        },
        auditLog: {
          create: vi.fn(async (args: { data: Record<string, unknown> }) => {
            const entry = {
              id: randomUUID(),
              createdAt: new Date(),
              ...args.data,
            };
            auditLogs.push(entry);
            return entry;
          }),
          findMany: vi.fn(
            async (args: {
              where?: { storeId?: string; actorType?: string; action?: string };
              take?: number;
            }) => {
              return auditLogs
                .filter((log) => {
                  if (args.where?.storeId && log['storeId'] !== args.where.storeId) return false;
                  if (args.where?.actorType && log['actorType'] !== args.where.actorType) return false;
                  if (args.where?.action && log['action'] !== args.where.action) return false;
                  return true;
                })
                .slice(0, args.take ?? 50);
            },
          ),
        },
      };
      return fn(tx);
    }),
  } as unknown as PrismaService;

  const cache = new InMemoryFeatureFlagCacheAdapter();
  const featureFlags = new FeatureFlagService(prisma, cache);
  const eventEmitter = new EventEmitter2();
  const service = new AdminService(prisma, featureFlags, eventEmitter);
  const controller = new AdminController(service);

  return {
    adminActor,
    foodStoreWithoutFssai,
    foodStoreWithFssai,
    hardwareStore,
    masterProducts,
    mockOrders,
    auditLogs,
    customItemId,
    nowMs,
    featureFlags,
    eventEmitter,
    service,
    controller,
  };
}

describe('AdminController role guards (@Roles("ADMIN"))', () => {
  it('blocks OWNER, STAFF, and CUSTOMER with 403 and unauthenticated with 401, while allowing ADMIN', async () => {
    const previousJwtSecret = process.env['JWT_SECRET'];
    process.env['JWT_SECRET'] = 'test-only-jwt-secret-with-more-than-32-characters-0123456789';

    try {
      const jwtService = new JwtTokenService();
      const guard = new JwtAuthGuard(jwtService, new Reflector());

      const makeContext = (authHeader?: string): ExecutionContext =>
        ({
          getClass: () => AdminController,
          getHandler: () => AdminController.prototype.listStores,
          switchToHttp: () => ({
            getRequest: () => ({ headers: authHeader ? { authorization: authHeader } : {} }),
          }),
        }) as unknown as ExecutionContext;

      await expect(guard.canActivate(makeContext())).rejects.toThrow(UnauthorizedException);

      for (const forbiddenRole of ['CUSTOMER', 'OWNER', 'STAFF'] as UserRole[]) {
        const token = await jwtService.signAccessToken({
          sub: randomUUID(),
          role: forbiddenRole,
          deviceId: 'test-device',
        });
        await expect(guard.canActivate(makeContext(`Bearer ${token}`))).rejects.toThrow(
          ForbiddenException,
        );
      }

      const adminToken = await jwtService.signAccessToken({
        sub: randomUUID(),
        role: 'ADMIN',
        deviceId: 'admin-device',
      });
      await expect(guard.canActivate(makeContext(`Bearer ${adminToken}`))).resolves.toBe(true);
    } finally {
      if (previousJwtSecret === undefined) {
        delete process.env['JWT_SECRET'];
      } else {
        process.env['JWT_SECRET'] = previousJwtSecret;
      }
    }
  });
});

describe('AdminService', () => {
  it('enforces server-side FSSAI check before LIVE for food stores, allows non-food stores, and writes AuditLog', async () => {
    const { adminActor, foodStoreWithoutFssai, foodStoreWithFssai, hardwareStore, auditLogs, service } =
      createAdminHarness();

    // Food store without FSSAI cannot be set LIVE.
    await expect(
      service.updateStoreStatus(
        adminActor,
        foodStoreWithoutFssai.id,
        AdminUpdateStoreStatusSchema.parse({ status: 'LIVE' }),
      ),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(auditLogs).toHaveLength(0);

    // Food store with valid 14-digit FSSAI can go LIVE -> writes ADMIN AuditLog.
    const approved = await service.updateStoreStatus(
      adminActor,
      foodStoreWithFssai.id,
      AdminUpdateStoreStatusSchema.parse({ status: 'LIVE', reason: 'Verified FSSAI' }),
    );
    expect(approved.store.status).toBe('LIVE');
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]).toMatchObject({
      actorType: 'ADMIN',
      actorUserId: adminActor.sub,
      action: 'ADMIN_UPDATE_STORE_STATUS',
      storeId: foodStoreWithFssai.id,
    });

    // Non-food store (HARDWARE) can go LIVE without FSSAI.
    const approvedHardware = await service.updateStoreStatus(
      adminActor,
      hardwareStore.id,
      AdminUpdateStoreStatusSchema.parse({ status: 'LIVE' }),
    );
    expect(approvedHardware.store.status).toBe('LIVE');
    expect(auditLogs).toHaveLength(2);
  });

  it('rejects restricted items and missing Legal Metrology fields on CSV import, and imports valid CSV with AuditLog', async () => {
    const { adminActor, masterProducts, auditLogs, service } = createAdminHarness();

    // CSV containing restricted cigarettes -> atomic 422 rejection, 0 products created.
    const restrictedCsv = [
      'categorySlug,brand,nameEn,nameKn,synonyms,unitType,packSizeLabel,mrpPaise,netQuantityLabel,countryOfOrigin',
      'staples-grains,Param,Toor Dal,ತೊಗರಿ ಬೇಳೆ,togari bele|toor dal,LOOSE_WEIGHT,1 kg,18500,1 kg,India',
      'staples-grains,ITC,Gold Flake Cigarette Pack,ಸಿಗರೇಟ್,smoke,PACKED,10 sticks,18000,10 sticks,India',
    ].join('\n');

    await expect(
      service.importMasterCatalog(
        adminActor,
        AdminImportMasterCatalogSchema.parse({ csv: restrictedCsv }),
      ),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(masterProducts).toHaveLength(0);

    // CSV missing Legal Metrology field (netQuantityLabel) -> 422 rejection.
    const missingMetrologyCsv = [
      'categorySlug,brand,nameEn,nameKn,packSizeLabel,mrpPaise,netQuantityLabel,countryOfOrigin',
      'staples-grains,Param,Toor Dal,ತೊಗರಿ ಬೇಳೆ,1 kg,18500,,India',
    ].join('\n');

    await expect(
      service.importMasterCatalog(
        adminActor,
        AdminImportMasterCatalogSchema.parse({ csv: missingMetrologyCsv }),
      ),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(masterProducts).toHaveLength(0);

    // Valid CSV imports cleanly and records ADMIN AuditLog.
    const validCsv = [
      'categorySlug,brand,nameEn,nameKn,synonyms,unitType,packSizeLabel,mrpPaise,netQuantityLabel,countryOfOrigin',
      'staples-grains,Param Select,"Toor Dal, Grade A",ತೊಗರಿ ಬೇಳೆ,togari bele|toor dal,LOOSE_WEIGHT,1 kg,18500,1 kg,India',
    ].join('\n');

    const result = await service.importMasterCatalog(
      adminActor,
      AdminImportMasterCatalogSchema.parse({ csv: validCsv }),
    );
    expect(result.createdCount).toBe(1);
    expect(result.updatedCount).toBe(0);
    expect(masterProducts).toHaveLength(1);
    expect(auditLogs[auditLogs.length - 1]).toMatchObject({
      actorType: 'ADMIN',
      action: 'ADMIN_IMPORT_MASTER_CATALOG',
    });
  });

  it('promotes valid custom item to MasterCatalog and records ADMIN AuditLog', async () => {
    const { adminActor, customItemId, masterProducts, auditLogs, service } = createAdminHarness();

    const reviewed = await service.reviewCustomItem(
      adminActor,
      customItemId,
      AdminReviewCustomItemSchema.parse({
        decision: 'PROMOTE_TO_MASTER',
        brand: 'Mysuru Sweets',
        packSizeLabel: '250 g',
        netQuantityLabel: '250 g',
        countryOfOrigin: 'India',
      }),
    );

    expect(reviewed.item.reviewStatus).toBe('APPROVED');
    expect(reviewed.item.masterProductId).toBeTruthy();
    expect(masterProducts).toHaveLength(1);
    expect(auditLogs[auditLogs.length - 1]).toMatchObject({
      actorType: 'ADMIN',
      action: 'ADMIN_REVIEW_CUSTOM_ITEM',
    });
  });

  it('updates feature flags, invalidates Valkey cache immediately, broadcasts store.flags_updated, and validates escalation config', async () => {
    const { adminActor, foodStoreWithFssai, featureFlags, eventEmitter, auditLogs, service } =
      createAdminHarness();

    const emittedEvents: StoreFlagsUpdatedEvent[] = [];
    eventEmitter.on(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, (ev: StoreFlagsUpdatedEvent) =>
      emittedEvents.push(ev),
    );

    // Prime feature-flag cache (ai_assistant_enabled = false).
    const before = await featureFlags.getEffectiveFlags(foodStoreWithFssai.id, 'Bengaluru');
    expect(before['ai_assistant_enabled']).toBe(false);

    // Admin enables store override for ai_assistant_enabled -> invalidates cache & emits Socket.IO event.
    await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        override: { scopeType: 'STORE', scopeId: foodStoreWithFssai.id, value: true },
      }),
    );

    const after = await featureFlags.getEffectiveFlags(foodStoreWithFssai.id, 'Bengaluru');
    expect(after['ai_assistant_enabled']).toBe(true);
    expect(emittedEvents).toHaveLength(1);
    expect(emittedEvents[0]?.storeId).toBe(foodStoreWithFssai.id);
    expect(emittedEvents[0]?.flags['ai_assistant_enabled']).toBe(true);
    expect(auditLogs[auditLogs.length - 1]).toMatchObject({
      actorType: 'ADMIN',
      action: 'ADMIN_UPDATE_FEATURE_FLAG',
    });

    // Invalid order_escalation_config rejected with 400.
    await expect(
      service.updateFeatureFlag(
        adminActor,
        'order_escalation_config',
        UpdateFeatureFlagSchema.parse({ defaultValue: { stepsSec: [0, 60] } }),
      ),
    ).rejects.toThrow(BadRequestException);

    // Non-UUID STORE scopeId rejected upfront with 400 before mutating DB.
    await expect(
      service.updateFeatureFlag(
        adminActor,
        'ai_assistant_enabled',
        UpdateFeatureFlagSchema.parse({
          override: { scopeType: 'STORE', scopeId: 'not-a-uuid-slug', value: true },
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateFeatureFlag(
        adminActor,
        'ai_assistant_enabled',
        UpdateFeatureFlagSchema.parse({
          removeOverride: { scopeType: 'STORE', scopeId: 'not-a-uuid-slug' },
        }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('normalizes CITY overrides case-insensitively and broadcasts per-store effective flags on city/multi-store updates', async () => {
    const {
      adminActor,
      foodStoreWithoutFssai,
      foodStoreWithFssai,
      hardwareStore,
      featureFlags,
      eventEmitter,
      service,
    } = createAdminHarness();

    const emittedEvents: StoreFlagsUpdatedEvent[] = [];
    eventEmitter.on(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, (ev: StoreFlagsUpdatedEvent) =>
      emittedEvents.push(ev),
    );

    // Explicit STORE override on foodStoreWithFssai = false.
    await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        override: { scopeType: 'STORE', scopeId: foodStoreWithFssai.id, value: false },
      }),
    );
    emittedEvents.length = 0;

    // Set CITY override with mixed case -> stored lowercase, broadcasts per-store effective flags
    // preserving foodStoreWithFssai's STORE override (false) while enabling other Bengaluru stores (true).
    const firstCityUpdate = await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        override: { scopeType: 'CITY', scopeId: 'Bengaluru', value: true },
      }),
    );
    expect(
      firstCityUpdate.flag.overrides.filter((o) => o.scopeType === 'CITY').map((o) => o.scopeId),
    ).toEqual(['bengaluru']);
    expect(emittedEvents.length).toBe(3);

    const byStore = new Map(emittedEvents.map((e) => [e.storeId, e.flags['ai_assistant_enabled']]));
    expect(byStore.get(foodStoreWithFssai.id)).toBe(false);
    expect(byStore.get(hardwareStore.id)).toBe(true);
    expect(byStore.get(foodStoreWithoutFssai.id)).toBe(true);

    // Updating with different casing ('BENGALURU') updates in place without creating duplicates.
    const secondCityUpdate = await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        override: { scopeType: 'CITY', scopeId: 'BENGALURU', value: false },
      }),
    );
    expect(secondCityUpdate.flag.overrides.filter((o) => o.scopeType === 'CITY')).toHaveLength(1);

    // Removing with different casing removes cleanly.
    const removedCity = await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        removeOverride: { scopeType: 'CITY', scopeId: 'Bengaluru' },
      }),
    );
    expect(removedCity.flag.overrides.filter((o) => o.scopeType === 'CITY')).toHaveLength(0);

    // Combined override (Store A) + removeOverride (Store B) invalidates and notifies BOTH stores.
    emittedEvents.length = 0;
    await service.updateFeatureFlag(
      adminActor,
      'ai_assistant_enabled',
      UpdateFeatureFlagSchema.parse({
        override: { scopeType: 'STORE', scopeId: hardwareStore.id, value: true },
        removeOverride: { scopeType: 'STORE', scopeId: foodStoreWithFssai.id },
      }),
    );
    expect(new Set(emittedEvents.map((e) => e.storeId))).toEqual(
      new Set([hardwareStore.id, foodStoreWithFssai.id]),
    );
    expect(await featureFlags.getBooleanFlag('ai_assistant_enabled', hardwareStore.id, 'Bengaluru')).toBe(
      true,
    );
  });

  it('pushes onlyStuck filter into DB query so older stuck orders are not truncated by limit', async () => {
    const { foodStoreWithFssai, mockOrders, nowMs, service } = createAdminHarness();

    // Add 3 newer fresh orders so total is 5, with only 1 stuck order that is the oldest.
    for (let i = 0; i < 3; i += 1) {
      mockOrders.push({
        id: randomUUID(),
        orderNumber: `PK-20261218-00001${i}`,
        storeId: foodStoreWithFssai.id,
        status: 'PLACED' as const,
        fulfillmentType: 'PICKUP' as const,
        paymentMethod: 'CASH' as const,
        paymentStatus: 'PENDING' as const,
        totalPaise: 10_000,
        placedAt: new Date(nowMs - (10 + i) * 1000),
        acceptedAt: null,
        completedAt: null,
        store: { id: foodStoreWithFssai.id, slug: 'ravi-stores', name: 'Ravi Kirana Stores', city: 'Bengaluru' },
        customer: { id: randomUUID(), name: `Fresh ${i}`, phone: '+919800000000' },
        _count: { items: 1 },
      });
    }

    // With limit=1 and onlyStuck=true, the older stuck order MUST still be returned!
    const stuckOnly = await service.monitorOrders(
      AdminOrdersMonitorQuerySchema.parse({ onlyStuck: 'true', limit: 1 }),
      new Date(nowMs),
    );
    expect(stuckOnly.totalCount).toBe(1);
    expect(stuckOnly.stuckPlacedCount).toBe(1);
    expect(stuckOnly.orders[0]?.orderNumber).toBe('PK-20261218-000001');
    expect(stuckOnly.orders[0]?.isStuckPlaced).toBe(true);
  });

  it('highlights stuck PLACED > 2 min orders with masked customer phones and filters audit logs', async () => {
    const { adminActor, foodStoreWithFssai, nowMs, service } = createAdminHarness();

    const monitor = await service.monitorOrders(
      AdminOrdersMonitorQuerySchema.parse({}),
      new Date(nowMs),
    );
    expect(monitor.totalCount).toBe(2);
    expect(monitor.stuckPlacedCount).toBe(1);
    expect(monitor.orders[0]?.isStuckPlaced).toBe(true);
    expect(monitor.orders[0]?.customer.phoneMasked).toBe('98XXXX3210');
    expect(monitor.orders[1]?.isStuckPlaced).toBe(false);

    await service.updateStoreStatus(
      adminActor,
      foodStoreWithFssai.id,
      AdminUpdateStoreStatusSchema.parse({ status: 'LIVE' }),
    );
    const logs = await service.listAuditLogs(
      AdminAuditLogsQuerySchema.parse({ actorType: 'ADMIN' }),
    );
    expect(logs.logs).toHaveLength(1);
    expect(logs.logs[0]?.action).toBe('ADMIN_UPDATE_STORE_STATUS');
  });
});
