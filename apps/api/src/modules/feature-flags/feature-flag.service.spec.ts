import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma.service';
import {
  FEATURE_FLAG_CACHE_TTL_SECONDS,
  InMemoryFeatureFlagCacheAdapter,
  type ValkeyClientLike,
  ValkeyFeatureFlagCacheAdapter,
} from './feature-flag-cache.adapter';
import { FeatureFlagService } from './feature-flag.service';
import { FeatureFlagsModule } from './feature-flags.module';

interface MockFlagRow {
  key: string;
  defaultValue: unknown;
  killSwitch: boolean;
  overrides: Array<{
    scopeType: 'CITY' | 'STORE';
    scopeId: string;
    value: unknown;
  }>;
}

function createMockPrismaForFlags(getFlags: () => MockFlagRow[]) {
  const findMany = vi.fn(async (args?: { include?: { overrides?: { where?: { OR?: Array<Record<string, unknown>> } } } }) => {
    const rows = getFlags();
    const orFilters = args?.include?.overrides?.where?.OR;
    if (!orFilters) {
      return rows.map(({ overrides: _overrides, ...rest }) => rest);
    }

    return rows.map((row) => ({
      ...row,
      overrides: row.overrides.filter((override) =>
        orFilters.some((clause) => {
          if (clause['scopeType'] !== override.scopeType) {
            return false;
          }
          const scopeIdClause = clause['scopeId'];
          if (typeof scopeIdClause === 'string') {
            return override.scopeId === scopeIdClause;
          }
          if (
            typeof scopeIdClause === 'object' &&
            scopeIdClause !== null &&
            typeof (scopeIdClause as { equals?: unknown }).equals === 'string'
          ) {
            const target = (scopeIdClause as { equals: string }).equals.toLowerCase();
            return override.scopeId.trim().toLowerCase() === target;
          }
          return false;
        }),
      ),
    }));
  });

  const prisma = {
    withSystem: vi.fn(async <T>(fn: (tx: { featureFlag: { findMany: typeof findMany } }) => Promise<T>) =>
      fn({ featureFlag: { findMany } }),
    ),
  } as unknown as PrismaService;

  return { prisma, findMany };
}

describe('FeatureFlagService', () => {
  it('enforces precedence order: killSwitch > store override > city override > global default', async () => {
    const storeA = randomUUID();
    const storeB = randomUUID();
    const storeC = randomUUID();

    const rows: MockFlagRow[] = [
      {
        key: 'ads_enabled',
        defaultValue: false,
        killSwitch: false,
        overrides: [
          { scopeType: 'CITY', scopeId: 'Bengaluru', value: true },
          { scopeType: 'STORE', scopeId: storeA, value: false },
        ],
      },
      {
        key: 'ai_assistant_enabled',
        defaultValue: true,
        killSwitch: true,
        overrides: [
          { scopeType: 'CITY', scopeId: 'Bengaluru', value: true },
          { scopeType: 'STORE', scopeId: storeA, value: true },
        ],
      },
      {
        key: 'whatsapp_updates_enabled',
        defaultValue: false,
        killSwitch: false,
        overrides: [{ scopeType: 'STORE', scopeId: storeC, value: true }],
      },
    ];

    const { prisma } = createMockPrismaForFlags(() => rows);
    const cache = new InMemoryFeatureFlagCacheAdapter();
    const service = new FeatureFlagService(prisma, cache);

    // Store A in Bengaluru: store override (false) beats city override (true); killSwitch beats all.
    const flagsA = await service.getEffectiveFlags(storeA, ' bengaluru ');
    expect(flagsA['ads_enabled']).toBe(false);
    expect(flagsA['ai_assistant_enabled']).toBe(false);
    expect(flagsA['whatsapp_updates_enabled']).toBe(false);

    // Store B in Bengaluru (case-insensitive city match): city override (true) beats global default (false).
    const flagsB = await service.getEffectiveFlags(storeB, 'BENGALURU');
    expect(flagsB['ads_enabled']).toBe(true);
    expect(flagsB['ai_assistant_enabled']).toBe(false);

    // Store C in Mysuru: store override beats global default; no city override for ads_enabled -> global default.
    const flagsC = await service.getEffectiveFlags(storeC, 'Mysuru');
    expect(flagsC['ads_enabled']).toBe(false);
    expect(flagsC['whatsapp_updates_enabled']).toBe(true);

    // Global lookup with no storeId/city returns global defaults (with killSwitch still enforced).
    const globalFlags = await service.getEffectiveFlags();
    expect(globalFlags['ads_enabled']).toBe(false);
    expect(globalFlags['ai_assistant_enabled']).toBe(false);
    expect(globalFlags['whatsapp_updates_enabled']).toBe(false);
  });

  it('caches resolved flags for 30 seconds and re-fetches from DB after TTL expires', async () => {
    const storeId = randomUUID();
    let nowMs = 1_000_000;
    let currentDefault = false;

    const { prisma, findMany } = createMockPrismaForFlags(() => [
      {
        key: 'ads_enabled',
        defaultValue: currentDefault,
        killSwitch: false,
        overrides: [],
      },
    ]);

    const cache = new InMemoryFeatureFlagCacheAdapter(() => nowMs);
    const service = new FeatureFlagService(prisma, cache);

    expect(await service.getBooleanFlag('ads_enabled', storeId, 'Bengaluru')).toBe(false);
    expect(findMany).toHaveBeenCalledTimes(1);

    // Mutate DB value while within 30s TTL: cache hit should still return false without DB call.
    currentDefault = true;
    nowMs += (FEATURE_FLAG_CACHE_TTL_SECONDS - 1) * 1000;
    expect(await service.getBooleanFlag('ads_enabled', storeId, 'Bengaluru')).toBe(false);
    expect(findMany).toHaveBeenCalledTimes(1);

    // Advance past 30s TTL: cache expires and re-fetches fresh value from DB.
    nowMs += 1001;
    expect(await service.getBooleanFlag('ads_enabled', storeId, 'Bengaluru')).toBe(true);
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('supports explicit global invalidation (version bump) and targeted store invalidation', async () => {
    const storeA = randomUUID();
    const storeB = randomUUID();
    const nowMs = 2_000_000;
    let flagAValue = false;
    let flagBValue = false;

    const { prisma, findMany } = createMockPrismaForFlags(() => [
      {
        key: 'ads_enabled',
        defaultValue: false,
        killSwitch: false,
        overrides: [
          { scopeType: 'STORE', scopeId: storeA, value: flagAValue },
          { scopeType: 'STORE', scopeId: storeB, value: flagBValue },
        ],
      },
    ]);

    const cache = new InMemoryFeatureFlagCacheAdapter(() => nowMs);
    const service = new FeatureFlagService(prisma, cache);

    // Populate cache for both stores.
    expect(await service.getBooleanFlag('ads_enabled', storeA, 'Bengaluru')).toBe(false);
    expect(await service.getBooleanFlag('ads_enabled', storeB, 'Bengaluru')).toBe(false);
    expect(findMany).toHaveBeenCalledTimes(2);

    // Update both in DB, then invalidate ONLY storeA.
    flagAValue = true;
    flagBValue = true;
    await service.invalidateCache({ storeId: storeA, city: 'Bengaluru' });

    expect(await service.getBooleanFlag('ads_enabled', storeA, 'Bengaluru')).toBe(true);
    expect(findMany).toHaveBeenCalledTimes(3);

    // Store B should still be served from cache (still false) until global invalidation.
    expect(await service.getBooleanFlag('ads_enabled', storeB, 'Bengaluru')).toBe(false);
    expect(findMany).toHaveBeenCalledTimes(3);

    // Global invalidation bumps version and forces fresh read for Store B immediately.
    await service.invalidateCache();
    expect(await service.getBooleanFlag('ads_enabled', storeB, 'Bengaluru')).toBe(true);
    expect(findMany).toHaveBeenCalledTimes(4);
  });

  it('returns fallback value when requested flag key does not exist', async () => {
    const { prisma } = createMockPrismaForFlags(() => []);
    const cache = new InMemoryFeatureFlagCacheAdapter();
    const service = new FeatureFlagService(prisma, cache);

    expect(await service.getFlagValue('nonexistent_flag', undefined, undefined, 'fallback')).toBe(
      'fallback',
    );
    expect(await service.getBooleanFlag('nonexistent_flag', undefined, undefined, false)).toBe(
      false,
    );
  });

  it('exports FeatureFlagService from FeatureFlagsModule for cross-module DI', () => {
    const exportsList = Reflect.getMetadata(MODULE_METADATA.EXPORTS, FeatureFlagsModule) as
      | unknown[]
      | undefined;
    expect(exportsList).toBeDefined();
    expect(exportsList).toContain(FeatureFlagService);
    expect(typeof FeatureFlagService.prototype.getEffectiveFlags).toBe('function');
  });
});

describe('ValkeyFeatureFlagCacheAdapter', () => {
  it('writes with 30s EX TTL, deletes keys, bumps version via INCR, and closes cleanly', async () => {
    const mockRedis: ValkeyClientLike = {
      get: vi.fn(async (key: string) => (key === 'ff:version' ? '3' : '{"ads_enabled":true}')),
      set: vi.fn(async () => 'OK'),
      del: vi.fn(async () => 1),
      incr: vi.fn(async () => 4),
      quit: vi.fn(async () => 'OK'),
      disconnect: vi.fn(),
      on: vi.fn(),
    };

    const adapter = ValkeyFeatureFlagCacheAdapter.withClient(mockRedis);

    expect(await adapter.getVersion()).toBe('3');
    expect(await adapter.get('ff:effective:v3:global:none')).toBe('{"ads_enabled":true}');

    await adapter.set('ff:effective:v3:global:none', '{"ads_enabled":false}', 30);
    expect(mockRedis.set).toHaveBeenCalledWith(
      'ff:effective:v3:global:none',
      '{"ads_enabled":false}',
      'EX',
      30,
    );

    await adapter.del('ff:effective:v3:global:none');
    expect(mockRedis.del).toHaveBeenCalledWith('ff:effective:v3:global:none');

    expect(await adapter.bumpVersion()).toBe('4');
    expect(mockRedis.incr).toHaveBeenCalledWith('ff:version');

    await adapter.onModuleDestroy();
    expect(mockRedis.quit).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully to PostgreSQL when Valkey throws runtime errors', async () => {
    const failingRedis: ValkeyClientLike = {
      get: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      set: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      del: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      incr: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      quit: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      disconnect: vi.fn(),
      on: vi.fn(),
    };

    const adapter = ValkeyFeatureFlagCacheAdapter.withClient(failingRedis);

    expect(await adapter.getVersion()).toBe('0');
    expect(await adapter.get('any-key')).toBeNull();
    await expect(adapter.set('any-key', '{}', 30)).resolves.toBeUndefined();
    await expect(adapter.del('any-key')).resolves.toBeUndefined();
    expect(await adapter.bumpVersion()).toBe('0');

    await adapter.close();
    expect(failingRedis.disconnect).toHaveBeenCalledTimes(1);
  });
});
