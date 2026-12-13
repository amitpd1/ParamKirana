import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  type INestApplication,
  Module,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { AGENT_POLICY_BOUNDS, DEFAULT_STORE_HOURS } from '@paramkirana/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../../common/auth/auth.guard';
import { type AccessTokenPayload, JwtTokenService } from '../../common/auth/jwt.service';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { PrismaService } from '../../common/prisma.service';
import { AgentGatewayController } from './agent-gateway.controller';
import { AgentGatewayService } from './agent-gateway.service';
import { ValkeyAgentRateLimiter } from './agent-rate-limiter';

interface StoreProductState {
  id: string;
  storeId: string;
  categoryId: string;
  masterProductId: string | null;
  customNameEn: string | null;
  pricePaise: number;
  mrpPaise: number;
  unitType: 'PACKED' | 'LOOSE_WEIGHT' | 'LOOSE_VOLUME';
  weightStepsGrams: number[];
  inStock: boolean;
  masterProduct?: { nameEn: string } | null;
}

interface AuditLogRecord {
  id: string;
  storeId: string;
  actorUserId: string;
  actorType: string;
  action: string;
  toolName: string;
  agentActionId: string;
  entityType: string;
  entityId: string;
  beforeJson: unknown;
  afterJson: unknown;
}

function createGatewayHarness(options?: {
  aiFlagEnabled?: boolean;
  products?: StoreProductState[];
  masterProducts?: Array<{
    id: string;
    nameEn: string;
    categoryId: string;
    mrpPaise: number;
    unitType: 'PACKED' | 'LOOSE_WEIGHT' | 'LOOSE_VOLUME';
    status: 'ACTIVE' | 'INACTIVE';
    isRestricted: boolean;
    synonyms: string[];
    category: { id: string; slug: string; isRestricted: boolean };
  }>;
}) {
  const storeAId = randomUUID();
  const storeBId = randomUUID();
  const ownerAId = randomUUID();
  const ownerBId = randomUUID();
  const categoryId = randomUUID();

  const ownerA: AccessTokenPayload = {
    sub: ownerAId,
    role: 'OWNER',
    deviceId: 'android-owner-a',
    storeId: storeAId,
  };

  const stores = new Map<
    string,
    {
      id: string;
      ownerUserId: string;
      city: string;
      isOpenNow: boolean;
      hoursJson: unknown;
    }
  >([
    [
      storeAId,
      {
        id: storeAId,
        ownerUserId: ownerAId,
        city: 'Bengaluru',
        isOpenNow: true,
        hoursJson: { ...DEFAULT_STORE_HOURS },
      },
    ],
    [
      storeBId,
      {
        id: storeBId,
        ownerUserId: ownerBId,
        city: 'Bengaluru',
        isOpenNow: true,
        hoursJson: { ...DEFAULT_STORE_HOURS },
      },
    ],
  ]);

  const itemAId = randomUUID();
  const itemBId = randomUUID();
  const looseItemAId = randomUUID();

  const products = new Map<string, StoreProductState>();
  const initialProducts: StoreProductState[] = options?.products ?? [
    {
      id: itemAId,
      storeId: storeAId,
      categoryId,
      masterProductId: null,
      customNameEn: 'Tata Salt 1 kg',
      pricePaise: 3_000,
      mrpPaise: 3_200,
      unitType: 'PACKED',
      weightStepsGrams: [],
      inStock: true,
      masterProduct: { nameEn: 'Tata Salt 1 kg' },
    },
    {
      id: looseItemAId,
      storeId: storeAId,
      categoryId,
      masterProductId: null,
      customNameEn: 'Toor Dal Loose',
      pricePaise: 15_000,
      mrpPaise: 18_000,
      unitType: 'LOOSE_WEIGHT',
      weightStepsGrams: [250, 500, 1000],
      inStock: true,
      masterProduct: { nameEn: 'Toor Dal Loose' },
    },
    {
      id: itemBId,
      storeId: storeBId,
      categoryId,
      masterProductId: null,
      customNameEn: 'Store B Milk 500 ml',
      pricePaise: 2_500,
      mrpPaise: 2_800,
      unitType: 'PACKED',
      weightStepsGrams: [],
      inStock: true,
      masterProduct: { nameEn: 'Store B Milk 500 ml' },
    },
  ];
  for (const p of initialProducts) {
    products.set(p.id, { ...p });
  }

  const masterProducts = new Map(
    (options?.masterProducts ?? []).map((mp) => [mp.id, mp]),
  );
  const auditLogsByActionId = new Map<string, AuditLogRecord>();
  const auditLogs: AuditLogRecord[] = [];
  let updateCallCount = 0;

  const makeTx = (scopedStoreId: string) => ({
    store: {
      findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        if (where.id !== scopedStoreId) return null;
        return stores.get(where.id) ?? null;
      }),
      update: vi
        .fn()
        .mockImplementation(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const current = stores.get(where.id);
            if (!current || current.id !== scopedStoreId) {
              throw new Error('RLS violation');
            }
            const next = { ...current, ...data };
            stores.set(where.id, next);
            return next;
          },
        ),
    },
    storeProduct: {
      findFirst: vi
        .fn()
        .mockImplementation(
          async ({
            where,
          }: {
            where: { id?: string; storeId?: string; masterProductId?: string };
          }) => {
            for (const p of products.values()) {
              if (p.storeId !== scopedStoreId) continue;
              if (where.id && p.id !== where.id) continue;
              if (where.masterProductId && p.masterProductId !== where.masterProductId) continue;
              return p;
            }
            return null;
          },
        ),
      findMany: vi
        .fn()
        .mockImplementation(
          async ({
            where,
            take,
          }: {
            where: { id?: { in: string[] }; storeId?: string; categoryId?: string };
            take?: number;
          }) => {
            let list = Array.from(products.values()).filter((p) => p.storeId === scopedStoreId);
            if (where.id?.in) {
              const idSet = new Set(where.id.in);
              list = list.filter((p) => idSet.has(p.id));
            }
            if (where.categoryId) {
              list = list.filter((p) => p.categoryId === where.categoryId);
            }
            return take !== undefined ? list.slice(0, take) : list;
          },
        ),
      update: vi
        .fn()
        .mockImplementation(
          async ({ where, data }: { where: { id: string }; data: Partial<StoreProductState> }) => {
            const current = products.get(where.id);
            if (!current || current.storeId !== scopedStoreId) {
              throw new Error('RLS violation');
            }
            updateCallCount += 1;
            const next = { ...current, ...data };
            products.set(where.id, next);
            return next;
          },
        ),
      updateMany: vi
        .fn()
        .mockImplementation(
          async ({
            where,
            data,
          }: {
            where: { id: { in: string[] }; storeId: string };
            data: Partial<StoreProductState>;
          }) => {
            let count = 0;
            for (const id of where.id.in) {
              const current = products.get(id);
              if (current && current.storeId === scopedStoreId) {
                products.set(id, { ...current, ...data });
                count += 1;
              }
            }
            updateCallCount += count;
            return { count };
          },
        ),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const created: StoreProductState = {
          id,
          storeId: scopedStoreId,
          categoryId: data['categoryId'] as string,
          masterProductId: (data['masterProductId'] as string | null) ?? null,
          customNameEn: null,
          pricePaise: data['pricePaise'] as number,
          mrpPaise: data['mrpPaise'] as number,
          unitType: data['unitType'] as StoreProductState['unitType'],
          weightStepsGrams: (data['weightStepsGrams'] as number[]) ?? [],
          inStock: Boolean(data['inStock']),
        };
        products.set(id, created);
        return created;
      }),
    },
    masterProduct: {
      findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        return masterProducts.get(where.id) ?? null;
      }),
    },
    auditLog: {
      findUnique: vi
        .fn()
        .mockImplementation(async ({ where }: { where: { agentActionId: string } }) => {
          const found = auditLogsByActionId.get(where.agentActionId);
          if (!found || found.storeId !== scopedStoreId) return null;
          return found;
        }),
      create: vi.fn().mockImplementation(async ({ data }: { data: Omit<AuditLogRecord, 'id'> }) => {
        const record: AuditLogRecord = {
          id: randomUUID(),
          ...data,
        };
        auditLogsByActionId.set(record.agentActionId, record);
        auditLogs.push(record);
        return record;
      }),
    },
  });

  const prisma = {
    withStore: async <T>(sid: string, fn: (tx: unknown) => Promise<T>) => fn(makeTx(sid)),
  } as unknown as PrismaService;

  const aiFlagEnabled = options?.aiFlagEnabled ?? true;
  const featureFlags = {
    resolveBooleanFlag: vi.fn().mockResolvedValue(aiFlagEnabled),
  } as unknown as FeatureFlagResolverService;

  const rateLimiter = new ValkeyAgentRateLimiter();
  const service = new AgentGatewayService(prisma, featureFlags, rateLimiter);

  return {
    service,
    ownerA,
    storeAId,
    storeBId,
    categoryId,
    itemAId,
    itemBId,
    looseItemAId,
    stores,
    products,
    auditLogs,
    getUpdateCallCount: () => updateCallCount,
  };
}

describe('B-05 AgentGatewayService security & policy engine', () => {
  it('returns { enabled: false } on config and 403 FEATURE_DISABLED on execute when ai_assistant_enabled is false', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: false });

    const config = await h.service.getAgentConfig(h.ownerA);
    expect(config).toEqual({ enabled: false });

    let caught: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemAId, newPricePaise: 2_800 },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ForbiddenException);
    expect((caught as ForbiddenException).getResponse()).toMatchObject({
      code: 'FEATURE_DISABLED',
    });
    expect(h.products.get(h.itemAId)?.pricePaise).toBe(3_000);
  });

  it('returns allowlisted tools and policy bounds when ai_assistant_enabled is true', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });
    const config = await h.service.getAgentConfig(h.ownerA);
    expect(config.enabled).toBe(true);
    expect(config.mutatingTools).toContain('update_item_price');
    expect(config.mutatingTools).not.toContain('update_upi_id');
    expect(config.policyBounds).toEqual(AGENT_POLICY_BOUNDS);
  });

  it('rejects unconfirmed calls (confirmedByOwner: false) with 400 OWNER_CONFIRMATION_REQUIRED', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    let caught: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: false,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemAId, newPricePaise: 2_800 },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BadRequestException);
    expect((caught as BadRequestException).getResponse()).toMatchObject({
      code: 'OWNER_CONFIRMATION_REQUIRED',
    });
  });

  it('replays duplicate agentActionId idempotently so mutation is applied only once', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });
    const actionId = randomUUID();
    const request = {
      agentActionId: actionId,
      confirmedByOwner: true,
      toolName: 'update_item_price',
      arguments: { storeProductId: h.itemAId, newPricePaise: 2_800 },
    };

    const first = await h.service.executeTool(h.ownerA, request);
    expect(first.replayed).toBe(false);
    expect(first.result).toMatchObject({ pricePaise: 2_800 });
    expect(h.getUpdateCallCount()).toBe(1);
    expect(h.auditLogs).toHaveLength(1);
    expect(h.auditLogs[0]).toMatchObject({
      actorType: 'OWNER_AGENT_ASSISTED',
      toolName: 'update_item_price',
      agentActionId: actionId,
      beforeJson: { storeProductId: h.itemAId, pricePaise: 3_000, mrpPaise: 3_200 },
      afterJson: { storeProductId: h.itemAId, pricePaise: 2_800, mrpPaise: 3_200 },
    });

    const second = await h.service.executeTool(h.ownerA, request);
    expect(second.replayed).toBe(true);
    expect(second.auditLogId).toBe(first.auditLogId);
    expect(second.result).toEqual(first.result);
    expect(h.getUpdateCallCount()).toBe(1);
    expect(h.auditLogs).toHaveLength(1);
  });

  it('rejects price > MRP with 422 PRICE_EXCEEDS_MRP and price <= 0 with 422 INVALID_PRICE', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    let overMrpErr: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemAId, newPricePaise: 3_500 },
      });
    } catch (err) {
      overMrpErr = err;
    }
    expect(overMrpErr).toBeInstanceOf(UnprocessableEntityException);
    expect((overMrpErr as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'PRICE_EXCEEDS_MRP',
    });

    let zeroPriceErr: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemAId, newPricePaise: 0 },
      });
    } catch (err) {
      zeroPriceErr = err;
    }
    expect(zeroPriceErr).toBeInstanceOf(UnprocessableEntityException);
    expect((zeroPriceErr as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'INVALID_PRICE',
    });
  });

  it('rejects >50% price drop without highRiskOverride (422) and allows it with highRiskOverride: true', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    // 60% drop: 3000 -> 1200 without override -> 422 HIGH_RISK_CONFIRMATION_REQUIRED
    let highRiskErr: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemAId, newPricePaise: 1_200 },
      });
    } catch (err) {
      highRiskErr = err;
    }
    expect(highRiskErr).toBeInstanceOf(UnprocessableEntityException);
    expect((highRiskErr as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'HIGH_RISK_CONFIRMATION_REQUIRED',
      deltaPercent: 60,
    });

    // With explicit highRiskOverride: true -> succeeds
    const res = await h.service.executeTool(h.ownerA, {
      agentActionId: randomUUID(),
      confirmedByOwner: true,
      highRiskOverride: true,
      toolName: 'update_item_price',
      arguments: { storeProductId: h.itemAId, newPricePaise: 1_200 },
    });
    expect(res.executed).toBe(true);
    expect(h.products.get(h.itemAId)?.pricePaise).toBe(1_200);
  });

  it('rejects 25-item bulk stock toggle with 422 BLAST_RADIUS_EXCEEDED', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });
    const twentyFiveIds = Array.from({ length: 25 }, () => randomUUID());

    let caught: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'toggle_item_stock',
        arguments: { storeProductIds: twentyFiveIds, inStock: false },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(UnprocessableEntityException);
    expect((caught as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'BLAST_RADIUS_EXCEEDED',
      maxAllowed: 20,
      requested: 25,
    });
  });

  it('blocks restricted items (tobacco/alcohol/medicine) on add_item_from_master with 422 RESTRICTED_ITEM_BLOCKED', async () => {
    const restrictedMasterId = randomUUID();
    const categoryId = randomUUID();
    const h = createGatewayHarness({
      aiFlagEnabled: true,
      masterProducts: [
        {
          id: restrictedMasterId,
          nameEn: 'Gold Flake Kings Cigarette Pack',
          categoryId,
          mrpPaise: 18_000,
          unitType: 'PACKED',
          status: 'ACTIVE',
          isRestricted: false,
          synonyms: ['cigarette', 'tobacco'],
          category: { id: categoryId, slug: 'tobacco', isRestricted: true },
        },
      ],
    });

    let caught: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'add_item_from_master',
        arguments: { masterProductId: restrictedMasterId, pricePaise: 18_000, inStock: true },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(UnprocessableEntityException);
    expect((caught as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'RESTRICTED_ITEM_BLOCKED',
    });
  });

  it('hard-blocks forbidden tools (update_upi_id, delete_store, accept_order, export_customer_pii) with 403 TOOL_FORBIDDEN', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    for (const forbiddenTool of [
      'update_upi_id',
      'delete_store',
      'accept_order',
      'export_customer_pii',
    ]) {
      let caught: unknown;
      try {
        await h.service.executeTool(h.ownerA, {
          agentActionId: randomUUID(),
          confirmedByOwner: true,
          toolName: forbiddenTool,
          arguments: {},
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ForbiddenException);
      expect((caught as ForbiddenException).getResponse()).toMatchObject({
        code: 'TOOL_FORBIDDEN',
        toolName: forbiddenTool,
      });
    }
  });

  it('enforces cross-store isolation so Store A owner cannot mutate Store B items', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    let caught: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: h.itemBId, newPricePaise: 2_000 },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(NotFoundException);
    expect(h.products.get(h.itemBId)?.pricePaise).toBe(2_500);
    expect(h.auditLogs).toHaveLength(0);
  });

  it('executes bulk_adjust_category_price, update_loose_item_price, update_store_hours, and toggle_store_open_status with audit trails', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    // 1. Bulk -5% discount on category
    const bulkRes = await h.service.executeTool(h.ownerA, {
      agentActionId: randomUUID(),
      confirmedByOwner: true,
      toolName: 'bulk_adjust_category_price',
      arguments: {
        categoryId: h.categoryId,
        adjustmentType: 'PERCENT',
        delta: -5,
        maxItems: 20,
      },
    });
    expect(bulkRes.executed).toBe(true);
    expect(h.products.get(h.itemAId)?.pricePaise).toBe(2_850);
    expect(h.products.get(h.looseItemAId)?.pricePaise).toBe(14_250);

    // 2. Update loose item price + weight steps
    const looseRes = await h.service.executeTool(h.ownerA, {
      agentActionId: randomUUID(),
      confirmedByOwner: true,
      toolName: 'update_loose_item_price',
      arguments: {
        storeProductId: h.looseItemAId,
        pricePerBaseUnitPaise: 14_500,
        weightStepsGrams: [500, 250, 1000],
      },
    });
    expect(looseRes.result).toMatchObject({
      pricePaise: 14_500,
      weightStepsGrams: [250, 500, 1000],
    });

    // 3. Update store hours for Sunday (dayOfWeek: 0)
    await h.service.executeTool(h.ownerA, {
      agentActionId: randomUUID(),
      confirmedByOwner: true,
      toolName: 'update_store_hours',
      arguments: {
        dayOfWeek: 0,
        openTime: '08:00',
        closeTime: '20:00',
        isClosed: false,
      },
    });
    expect((h.stores.get(h.storeAId)?.hoursJson as Record<string, unknown>)['sun']).toEqual({
      open: true,
      openTime: '08:00',
      closeTime: '20:00',
    });

    // 4. Toggle store open status
    await h.service.executeTool(h.ownerA, {
      agentActionId: randomUUID(),
      confirmedByOwner: true,
      toolName: 'toggle_store_open_status',
      arguments: { isOpenNow: false },
    });
    expect(h.stores.get(h.storeAId)?.isOpenNow).toBe(false);
    expect(h.auditLogs).toHaveLength(4);
    expect(h.auditLogs.every((a) => a.actorType === 'OWNER_AGENT_ASSISTED')).toBe(true);
  });

  it('enforces 30 mutations / 5 min per-store rate limit with 429 AGENT_RATE_LIMITED', async () => {
    const h = createGatewayHarness({ aiFlagEnabled: true });

    for (let i = 0; i < AGENT_POLICY_BOUNDS.maxMutationsPerFiveMin; i += 1) {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'toggle_store_open_status',
        arguments: { isOpenNow: i % 2 === 0 },
      });
    }

    let rateErr: unknown;
    try {
      await h.service.executeTool(h.ownerA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'toggle_store_open_status',
        arguments: { isOpenNow: true },
      });
    } catch (err) {
      rateErr = err;
    }

    expect(rateErr).toBeInstanceOf(HttpException);
    expect((rateErr as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect((rateErr as HttpException).getResponse()).toMatchObject({
      code: 'AGENT_RATE_LIMITED',
    });
  });
});

describe('B-05 AgentGatewayController HTTP auth, roles, and kill switch', () => {
  const secret = 'agent-http-test-jwt-secret-at-least-32-characters-01';
  let app: INestApplication;
  let handler: (req: IncomingMessage, res: ServerResponse) => void;
  let jwtService: JwtTokenService;

  const harness = createGatewayHarness({ aiFlagEnabled: false });

  @Module({
    controllers: [AgentGatewayController],
    providers: [
      {
        provide: JwtTokenService,
        useFactory: () => new JwtTokenService(secret, 300),
      },
      JwtAuthGuard,
      {
        provide: AgentGatewayService,
        useValue: harness.service,
      },
    ],
  })
  class TestAgentHttpModule {}

  function sendHttp(opts: {
    method?: string;
    path: string;
    token?: string;
    body?: unknown;
  }): Promise<{ status: number; json: unknown }> {
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      const req = new IncomingMessage(socket);
      req.method = opts.method ?? 'GET';
      req.url = opts.path;
      const payload = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
      req.headers = {
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(payload !== undefined
          ? {
              'content-type': 'application/json',
              'content-length': String(Buffer.byteLength(payload)),
            }
          : {}),
      };

      const res = new ServerResponse(req);
      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = ((chunk: unknown, ...rest: unknown[]) => {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        return (origWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
      }) as ServerResponse['write'];

      res.end = ((chunk?: unknown, ...rest: unknown[]) => {
        if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        const out = (origEnd as (...args: unknown[]) => ServerResponse)(chunk, ...rest);
        const text = Buffer.concat(chunks).toString('utf8');
        let json: unknown = undefined;
        try {
          json = text.length > 0 ? JSON.parse(text) : undefined;
        } catch {
          json = undefined;
        }
        resolve({ status: res.statusCode, json });
        return out;
      }) as ServerResponse['end'];

      res.on('error', reject);
      handler(req, res);
      if (payload !== undefined) req.push(payload);
      req.push(null);
    });
  }

  beforeAll(async () => {
    Reflect.defineMetadata('design:paramtypes', [JwtTokenService, Reflector], JwtAuthGuard);
    Reflect.defineMetadata('design:paramtypes', [AgentGatewayService], AgentGatewayController);
    app = await NestFactory.create(TestAgentHttpModule, { logger: false });
    await app.init();
    handler = app.getHttpAdapter().getInstance() as (
      req: IncomingMessage,
      res: ServerResponse,
    ) => void;
    jwtService = app.get(JwtTokenService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces JWT auth, blocks CUSTOMER/STAFF with 403, and enforces kill switch for OWNER over HTTP', async () => {
    const noAuth = await sendHttp({ path: '/api/v1/owner/agent/config' });
    expect(noAuth.status).toBe(401);

    const customerToken = await jwtService.signAccessToken({
      sub: randomUUID(),
      role: 'CUSTOMER',
      deviceId: 'web-1',
    });
    const customerRes = await sendHttp({
      path: '/api/v1/owner/agent/config',
      token: customerToken,
    });
    expect(customerRes.status).toBe(403);

    const staffToken = await jwtService.signAccessToken({
      sub: randomUUID(),
      role: 'STAFF',
      deviceId: 'android-staff',
      storeId: harness.storeAId,
    });
    const staffRes = await sendHttp({
      path: '/api/v1/owner/agent/config',
      token: staffToken,
    });
    expect(staffRes.status).toBe(403);

    const ownerToken = await jwtService.signAccessToken(harness.ownerA);
    const configRes = await sendHttp({
      path: '/api/v1/owner/agent/config',
      token: ownerToken,
    });
    expect(configRes.status).toBe(200);
    expect(configRes.json).toEqual({ enabled: false });

    const execRes = await sendHttp({
      method: 'POST',
      path: '/api/v1/owner/agent/execute',
      token: ownerToken,
      body: {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'toggle_store_open_status',
        arguments: { isOpenNow: false },
      },
    });
    expect(execRes.status).toBe(403);
    expect(execRes.json).toMatchObject({ code: 'FEATURE_DISABLED' });
  });
});

// Live PostgreSQL RLS cross-store isolation + AuditLog idempotency test (runs in CI where DATABASE_URL is set)
const hasDb = Boolean(process.env['DATABASE_URL']);

describe.skipIf(!hasDb)('B-05 AgentGatewayService (live Postgres & RLS isolation)', () => {
  const prisma = new PrismaService();
  const featureFlags = new FeatureFlagResolverService(prisma);
  const rateLimiter = new ValkeyAgentRateLimiter();
  const service = new AgentGatewayService(prisma, featureFlags, rateLimiter);

  const suffix = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdStoreIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdOverrideIds: string[] = [];

  afterAll(async () => {
    await prisma.withSystem(async (tx) => {
      if (createdOverrideIds.length > 0) {
        await tx.featureFlagOverride.deleteMany({ where: { id: { in: createdOverrideIds } } });
      }
      if (createdStoreIds.length > 0) {
        await tx.storeProduct.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.auditLog.deleteMany({ where: { storeId: { in: createdStoreIds } } });
        await tx.store.deleteMany({ where: { id: { in: createdStoreIds } } });
      }
      if (createdCategoryIds.length > 0) {
        await tx.masterCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
      }
      if (createdUserIds.length > 0) {
        await tx.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    });
    await rateLimiter.close();
    await prisma.$disconnect();
  });

  it('enforces real Postgres RLS so Store A owner cannot mutate Store B item via agent gateway', async () => {
    const setup = await prisma.withSystem(async (tx) => {
      const ownerA = await tx.user.create({
        data: { phone: `+919840${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      const ownerB = await tx.user.create({
        data: { phone: `+919841${suffix.slice(0, 6)}`, role: 'OWNER', isAgeVerified18: true },
      });
      createdUserIds.push(ownerA.id, ownerB.id);

      const storeA = await tx.store.create({
        data: {
          slug: `agent-rls-a-${suffix}`,
          name: `Agent Store A ${suffix}`,
          ownerUserId: ownerA.id,
          phone: ownerA.phone,
          addressLine: '1st Main, Indiranagar',
          city: 'Bengaluru',
          pincode: '560038',
          deliveryPincodes: ['560038'],
          status: 'LIVE',
        },
      });
      const storeB = await tx.store.create({
        data: {
          slug: `agent-rls-b-${suffix}`,
          name: `Agent Store B ${suffix}`,
          ownerUserId: ownerB.id,
          phone: ownerB.phone,
          addressLine: '2nd Main, Koramangala',
          city: 'Bengaluru',
          pincode: '560034',
          deliveryPincodes: ['560034'],
          status: 'LIVE',
        },
      });
      createdStoreIds.push(storeA.id, storeB.id);

      const category = await tx.masterCategory.create({
        data: {
          slug: `agent-cat-${suffix}`,
          nameEn: 'Agent Test Staples',
        },
      });
      createdCategoryIds.push(category.id);

      const itemB = await tx.storeProduct.create({
        data: {
          storeId: storeB.id,
          categoryId: category.id,
          customNameEn: 'Store B Protected Dal',
          pricePaise: 12_000,
          mrpPaise: 15_000,
          unitType: 'PACKED',
          inStock: true,
        },
      });

      const flag = await tx.featureFlag.upsert({
        where: { key: 'ai_assistant_enabled' },
        update: {},
        create: {
          key: 'ai_assistant_enabled',
          description: 'AI assistant kill switch',
          defaultValue: false,
          killSwitch: false,
        },
      });
      const override = await tx.featureFlagOverride.create({
        data: {
          flagId: flag.id,
          scopeType: 'STORE',
          scopeId: storeA.id,
          value: true,
        },
      });
      createdOverrideIds.push(override.id);

      return { ownerA, storeA, storeB, itemB };
    });

    const userA: AccessTokenPayload = {
      sub: setup.ownerA.id,
      role: 'OWNER',
      deviceId: 'android-rls-a',
      storeId: setup.storeA.id,
    };

    await expect(
      service.executeTool(userA, {
        agentActionId: randomUUID(),
        confirmedByOwner: true,
        toolName: 'update_item_price',
        arguments: { storeProductId: setup.itemB.id, newPricePaise: 11_000 },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    const unchanged = await prisma.withStore(setup.storeB.id, (tx) =>
      tx.storeProduct.findUnique({ where: { id: setup.itemB.id } }),
    );
    expect(unchanged?.pricePaise).toBe(12_000);
  });
});
