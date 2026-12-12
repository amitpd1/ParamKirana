import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';

export interface FlagOverrideInput {
  scopeType: 'CITY' | 'STORE';
  scopeId: string;
  value: unknown;
}

export interface FlagDefinitionInput {
  key: string;
  defaultValue: unknown;
  killSwitch: boolean;
  overrides: FlagOverrideInput[];
}

export function resolveEffectiveFlagValue(
  flag: FlagDefinitionInput,
  storeId?: string,
  city?: string,
): unknown {
  if (flag.killSwitch) {
    return false;
  }

  if (storeId) {
    const storeOverride = flag.overrides.find(
      (o) => o.scopeType === 'STORE' && o.scopeId === storeId,
    );
    if (storeOverride !== undefined) {
      return storeOverride.value;
    }
  }

  if (city) {
    const normalizedCity = city.trim().toLowerCase();
    const cityOverride = flag.overrides.find(
      (o) => o.scopeType === 'CITY' && o.scopeId.trim().toLowerCase() === normalizedCity,
    );
    if (cityOverride !== undefined) {
      return cityOverride.value;
    }
  }

  return flag.defaultValue;
}

@Injectable()
export class FeatureFlagResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveAllForStore(storeId: string, city: string): Promise<Record<string, unknown>> {
    const flags = await this.prisma.withSystem((tx) =>
      tx.featureFlag.findMany({
        include: {
          overrides: {
            where: {
              OR: [
                { scopeType: 'STORE', scopeId: storeId },
                { scopeType: 'CITY', scopeId: city },
              ],
            },
          },
        },
        orderBy: { key: 'asc' },
      }),
    );

    const resolved: Record<string, unknown> = {};
    for (const flag of flags) {
      resolved[flag.key] = resolveEffectiveFlagValue(flag, storeId, city);
    }
    return resolved;
  }

  async resolveFlagValue(
    key: string,
    storeId?: string,
    city?: string,
    fallback?: unknown,
  ): Promise<unknown> {
    const flag = await this.prisma.withSystem((tx) =>
      tx.featureFlag.findUnique({
        where: { key },
        include: {
          overrides: true,
        },
      }),
    );

    if (!flag) {
      return fallback;
    }

    return resolveEffectiveFlagValue(flag, storeId, city);
  }

  async resolveBooleanFlag(
    key: string,
    storeId?: string,
    city?: string,
    fallback = false,
  ): Promise<boolean> {
    const value = await this.resolveFlagValue(key, storeId, city, fallback);
    return value === true;
  }
}
