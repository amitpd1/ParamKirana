import { Inject, Injectable } from '@nestjs/common';
import { resolveEffectiveFlagValue } from '../../common/feature-flag-resolver.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import {
  FEATURE_FLAG_CACHE_ADAPTER,
  FEATURE_FLAG_CACHE_TTL_SECONDS,
  type FeatureFlagCacheAdapter,
} from './feature-flag-cache.adapter';

export interface InvalidateFeatureFlagCacheScope {
  storeId?: string;
  city?: string;
}

function normalizeCity(city?: string): string {
  return (city ?? '').trim().toLowerCase();
}

function buildEffectiveFlagsCacheKey(
  version: string,
  storeId?: string,
  normalizedCity?: string,
): string {
  const storePart = storeId && storeId.trim().length > 0 ? storeId.trim() : 'global';
  const cityPart = normalizedCity && normalizedCity.length > 0 ? normalizedCity : 'none';
  return `ff:effective:v${version}:${storePart}:${cityPart}`;
}

function parseCachedFlags(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

@Injectable()
export class FeatureFlagService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(FEATURE_FLAG_CACHE_ADAPTER)
    private readonly cache: FeatureFlagCacheAdapter,
  ) {}

  async getEffectiveFlags(
    storeId?: string,
    city?: string,
  ): Promise<Record<string, unknown>> {
    const cleanStoreId = storeId?.trim() || undefined;
    const normalizedCity = normalizeCity(city);
    const version = await this.cache.getVersion();
    const cacheKey = buildEffectiveFlagsCacheKey(version, cleanStoreId, normalizedCity);

    const cachedRaw = await this.cache.get(cacheKey);
    if (cachedRaw !== null) {
      const cached = parseCachedFlags(cachedRaw);
      if (cached !== null) {
        return cached;
      }
    }

    const flags = await this.prisma.withSystem(async (tx) => {
      const overrideFilters = [
        ...(cleanStoreId ? [{ scopeType: 'STORE' as const, scopeId: cleanStoreId }] : []),
        ...(normalizedCity
          ? [
              {
                scopeType: 'CITY' as const,
                scopeId: { equals: normalizedCity, mode: 'insensitive' as const },
              },
            ]
          : []),
      ];

      if (overrideFilters.length === 0) {
        const rows = await tx.featureFlag.findMany({
          orderBy: { key: 'asc' },
        });
        return rows.map((row) => ({ ...row, overrides: [] }));
      }

      return tx.featureFlag.findMany({
        include: {
          overrides: {
            where: {
              OR: overrideFilters,
            },
          },
        },
        orderBy: { key: 'asc' },
      });
    });

    const resolved: Record<string, unknown> = {};
    for (const flag of flags) {
      resolved[flag.key] = resolveEffectiveFlagValue(
        flag,
        cleanStoreId,
        normalizedCity || undefined,
      );
    }

    await this.cache.set(cacheKey, JSON.stringify(resolved), FEATURE_FLAG_CACHE_TTL_SECONDS);
    return resolved;
  }

  async getFlagValue(
    key: string,
    storeId?: string,
    city?: string,
    fallback?: unknown,
  ): Promise<unknown> {
    const flags = await this.getEffectiveFlags(storeId, city);
    if (Object.prototype.hasOwnProperty.call(flags, key)) {
      return flags[key];
    }
    return fallback;
  }

  async getBooleanFlag(
    key: string,
    storeId?: string,
    city?: string,
    fallback = false,
  ): Promise<boolean> {
    const value = await this.getFlagValue(key, storeId, city, fallback);
    return value === true;
  }

  async invalidateCache(scope?: InvalidateFeatureFlagCacheScope): Promise<void> {
    const cleanStoreId = scope?.storeId?.trim() || undefined;
    const normalizedCity = normalizeCity(scope?.city);

    if (cleanStoreId && normalizedCity) {
      const version = await this.cache.getVersion();
      await Promise.all([
        this.cache.del(buildEffectiveFlagsCacheKey(version, cleanStoreId, normalizedCity)),
        this.cache.del(buildEffectiveFlagsCacheKey(version, cleanStoreId, '')),
      ]);
      appLogger.info(
        { event: 'feature_flag_cache_invalidated', scope: 'store', storeId: cleanStoreId },
        'Invalidated store feature-flag cache',
      );
      return;
    }

    const nextVersion = await this.cache.bumpVersion();
    appLogger.info(
      {
        event: 'feature_flag_cache_invalidated',
        scope: 'global',
        cacheVersion: nextVersion,
      },
      'Invalidated all feature-flag cache entries',
    );
  }
}
