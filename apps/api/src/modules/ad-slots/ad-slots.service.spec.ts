import { randomUUID } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { type AdPageType, RecordAdEventSchema } from '@paramkirana/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLogger } from '../../common/logger';
import type { PrismaService } from '../../common/prisma.service';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InMemoryFeatureFlagCacheAdapter } from '../feature-flags/feature-flag-cache.adapter';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';
import { AdSlotsController } from './ad-slots.controller';
import { AdSlotService } from './ad-slots.service';

interface MockStoreRow {
  id: string;
  slug: string;
  city: string;
  status: 'DRAFT' | 'PENDING_VERIFICATION' | 'LIVE' | 'SUSPENDED';
}

interface MockAdSlotRow {
  slotKey: string;
  pageType: AdPageType;
  maxPerPage: number;
  houseOnly: boolean;
  enabled: boolean;
}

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

function createAdSlotsHarness(options: {
  stores?: MockStoreRow[];
  slots?: MockAdSlotRow[];
  flags?: MockFlagRow[];
}) {
  const stores = options.stores ?? [];
  const slots = options.slots ?? [];
  const flags = options.flags ?? [];
  const createdEvents: Array<{
    id: string;
    rlsStoreId: string;
    storeId: string;
    slotKey: string;
    campaignId: string | null;
    eventType: string;
  }> = [];

  const withSystem = vi.fn(async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const tx = {
      featureFlag: {
        findMany: vi.fn(
          async (args?: {
            include?: { overrides?: { where?: { OR?: Array<Record<string, unknown>> } } };
          }) => {
            const orFilters = args?.include?.overrides?.where?.OR;
            if (!orFilters) {
              return flags.map(({ overrides: _overrides, ...rest }) => rest);
            }
            return flags.map((flag) => ({
              ...flag,
              overrides: flag.overrides.filter((override) =>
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
                    return (
                      override.scopeId.trim().toLowerCase() ===
                      (scopeIdClause as { equals: string }).equals.toLowerCase()
                    );
                  }
                  return false;
                }),
              ),
            }));
          },
        ),
      },
      adSlot: {
        findMany: vi.fn(
          async (args?: {
            where?: { enabled?: boolean; houseOnly?: boolean; pageType?: AdPageType };
          }) => {
            return slots
              .filter((slot) => {
                if (args?.where?.enabled !== undefined && slot.enabled !== args.where.enabled) {
                  return false;
                }
                if (
                  args?.where?.houseOnly !== undefined &&
                  slot.houseOnly !== args.where.houseOnly
                ) {
                  return false;
                }
                if (args?.where?.pageType !== undefined && slot.pageType !== args.where.pageType) {
                  return false;
                }
                return true;
              })
              .sort(
                (a, b) =>
                  a.pageType.localeCompare(b.pageType) || a.slotKey.localeCompare(b.slotKey),
              );
          },
        ),
        findUnique: vi.fn(async (args: { where: { slotKey: string } }) => {
          return slots.find((slot) => slot.slotKey === args.where.slotKey) ?? null;
        }),
      },
      store: {
        findUnique: vi.fn(async (args: { where: { slug: string } }) => {
          return stores.find((store) => store.slug === args.where.slug) ?? null;
        }),
      },
    };
    return fn(tx);
  });

  const withStore = vi.fn(
    async <T>(storeId: string, fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        adEvent: {
          create: vi.fn(
            async (args: {
              data: {
                storeId: string;
                slotKey: string;
                campaignId: string | null;
                eventType: string;
              };
            }) => {
              const id = randomUUID();
              createdEvents.push({
                id,
                rlsStoreId: storeId,
                storeId: args.data.storeId,
                slotKey: args.data.slotKey,
                campaignId: args.data.campaignId,
                eventType: args.data.eventType,
              });
              return { id };
            },
          ),
        },
      };
      return fn(tx);
    },
  );

  const prisma = { withSystem, withStore } as unknown as PrismaService;
  const cache = new InMemoryFeatureFlagCacheAdapter();
  const featureFlags = new FeatureFlagService(prisma, cache);
  const service = new AdSlotService(prisma, featureFlags);
  const controller = new AdSlotsController(service);

  return { prisma, withSystem, withStore, service, controller, createdEvents };
}

describe('AdSlotService & AdSlotsController', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns empty list when ads_enabled is false even if enabled house and external slots exist', async () => {
    const storeId = randomUUID();
    const { service } = createAdSlotsHarness({
      flags: [{ key: 'ads_enabled', defaultValue: false, killSwitch: false, overrides: [] }],
      slots: [
        {
          slotKey: 'STORE_HOME_TOP',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
        {
          slotKey: 'STORE_HOME_EXTERNAL',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: false,
          enabled: true,
        },
      ],
    });

    const result = await service.getSlotsForStorePage(storeId, 'Bengaluru');
    expect(result).toEqual([]);
  });

  it('returns only enabled houseOnly slots by default when ads_enabled is true and respects pageType & maxPerPage', async () => {
    const storeId = randomUUID();
    const { service } = createAdSlotsHarness({
      flags: [
        {
          key: 'ads_enabled',
          defaultValue: false,
          killSwitch: false,
          overrides: [{ scopeType: 'STORE', scopeId: storeId, value: true }],
        },
      ],
      slots: [
        {
          slotKey: 'STORE_HOME_A',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
        {
          slotKey: 'STORE_HOME_B',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
        {
          slotKey: 'STORE_HOME_EXTERNAL',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: false,
          enabled: true,
        },
        {
          slotKey: 'SEARCH_DISABLED',
          pageType: 'SEARCH',
          maxPerPage: 1,
          houseOnly: true,
          enabled: false,
        },
        {
          slotKey: 'SEARCH_HOUSE',
          pageType: 'SEARCH',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
      ],
    });

    const allSlots = await service.getSlotsForStorePage(storeId, 'Bengaluru');
    expect(allSlots).toEqual([
      {
        slotKey: 'SEARCH_HOUSE',
        pageType: 'SEARCH',
        maxPerPage: 1,
        houseOnly: true,
      },
      {
        slotKey: 'STORE_HOME_A',
        pageType: 'STORE_HOME',
        maxPerPage: 1,
        houseOnly: true,
      },
    ]);
    expect(allSlots.every((slot) => slot.houseOnly)).toBe(true);

    const searchOnly = await service.getSlotsForStorePage(storeId, 'Bengaluru', 'SEARCH');
    expect(searchOnly).toEqual([
      {
        slotKey: 'SEARCH_HOUSE',
        pageType: 'SEARCH',
        maxPerPage: 1,
        houseOnly: true,
      },
    ]);
  });

  it('returns empty list when ads_enabled killSwitch is true even if store override is true', async () => {
    const storeId = randomUUID();
    const { service } = createAdSlotsHarness({
      flags: [
        {
          key: 'ads_enabled',
          defaultValue: true,
          killSwitch: true,
          overrides: [{ scopeType: 'STORE', scopeId: storeId, value: true }],
        },
      ],
      slots: [
        {
          slotKey: 'STORE_HOME_TOP',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
      ],
    });

    const result = await service.getSlotsForStorePage(storeId, 'Bengaluru');
    expect(result).toEqual([]);
  });

  it('rejects unknown/PII fields on ad-events via strict RecordAdEventSchema', () => {
    const pipe = new ZodValidationPipe(RecordAdEventSchema);

    expect(() =>
      pipe.transform({
        slotKey: 'STORE_HOME_TOP',
        eventType: 'IMPRESSION',
        phone: '+919876543210',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      pipe.transform({
        slotKey: 'STORE_HOME_TOP',
        eventType: 'CLICK',
        userId: randomUUID(),
      }),
    ).toThrow(BadRequestException);

    expect(
      pipe.transform({
        slotKey: 'STORE_HOME_TOP',
        eventType: 'IMPRESSION',
        campaignId: 'house-festival-01',
      }),
    ).toEqual({
      slotKey: 'STORE_HOME_TOP',
      eventType: 'IMPRESSION',
      campaignId: 'house-festival-01',
    });
  });

  it('returns 404 for unknown or non-LIVE stores on ad-events', async () => {
    const draftStore: MockStoreRow = {
      id: randomUUID(),
      slug: 'draft-kirana',
      city: 'Bengaluru',
      status: 'DRAFT',
    };
    const suspendedStore: MockStoreRow = {
      id: randomUUID(),
      slug: 'suspended-kirana',
      city: 'Bengaluru',
      status: 'SUSPENDED',
    };
    const { controller } = createAdSlotsHarness({
      stores: [draftStore, suspendedStore],
    });

    await expect(
      controller.recordAdEvent('missing-store', {
        slotKey: 'STORE_HOME_TOP',
        eventType: 'IMPRESSION',
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      controller.recordAdEvent('draft-kirana', {
        slotKey: 'STORE_HOME_TOP',
        eventType: 'IMPRESSION',
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      controller.recordAdEvent('suspended-kirana', {
        slotKey: 'STORE_HOME_TOP',
        eventType: 'IMPRESSION',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('does not persist ad events when ads_enabled is false', async () => {
    const liveStore: MockStoreRow = {
      id: randomUUID(),
      slug: 'ravi-stores',
      city: 'Bengaluru',
      status: 'LIVE',
    };
    const { controller, withStore, createdEvents } = createAdSlotsHarness({
      stores: [liveStore],
      flags: [{ key: 'ads_enabled', defaultValue: false, killSwitch: false, overrides: [] }],
      slots: [
        {
          slotKey: 'STORE_HOME_TOP',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
      ],
    });

    const result = await controller.recordAdEvent('ravi-stores', {
      slotKey: 'STORE_HOME_TOP',
      eventType: 'IMPRESSION',
    });

    expect(result).toEqual({ recorded: false, reason: 'ADS_DISABLED' });
    expect(withStore).not.toHaveBeenCalled();
    expect(createdEvents).toHaveLength(0);
  });

  it('rejects disabled or external ad slots when ads_enabled is true', async () => {
    const liveStore: MockStoreRow = {
      id: randomUUID(),
      slug: 'ravi-stores',
      city: 'Bengaluru',
      status: 'LIVE',
    };
    const { controller, withStore } = createAdSlotsHarness({
      stores: [liveStore],
      flags: [{ key: 'ads_enabled', defaultValue: true, killSwitch: false, overrides: [] }],
      slots: [
        {
          slotKey: 'DISABLED_SLOT',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: false,
        },
        {
          slotKey: 'EXTERNAL_SLOT',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: false,
          enabled: true,
        },
      ],
    });

    await expect(
      controller.recordAdEvent('ravi-stores', {
        slotKey: 'DISABLED_SLOT',
        eventType: 'CLICK',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.recordAdEvent('ravi-stores', {
        slotKey: 'EXTERNAL_SLOT',
        eventType: 'CLICK',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(withStore).not.toHaveBeenCalled();
  });

  it('records contextual ad events inside RLS withStore(store.id) and logs zero PII', async () => {
    const storeA: MockStoreRow = {
      id: randomUUID(),
      slug: 'ravi-stores',
      city: 'Bengaluru',
      status: 'LIVE',
    };
    const storeB: MockStoreRow = {
      id: randomUUID(),
      slug: 'sri-lakshmi-stores',
      city: 'Bengaluru',
      status: 'LIVE',
    };

    const loggerSpy = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined as never);

    const { controller, withStore, createdEvents } = createAdSlotsHarness({
      stores: [storeA, storeB],
      flags: [{ key: 'ads_enabled', defaultValue: true, killSwitch: false, overrides: [] }],
      slots: [
        {
          slotKey: 'STORE_HOME_TOP',
          pageType: 'STORE_HOME',
          maxPerPage: 1,
          houseOnly: true,
          enabled: true,
        },
      ],
    });

    const result = await controller.recordAdEvent('ravi-stores', {
      slotKey: 'STORE_HOME_TOP',
      eventType: 'IMPRESSION',
      campaignId: 'house-welcome-01',
    });

    expect(result.recorded).toBe(true);
    expect(result.eventId).toBeDefined();

    // Cross-store RLS isolation: written strictly inside storeA's RLS context, never storeB.
    expect(withStore).toHaveBeenCalledTimes(1);
    expect(withStore.mock.calls[0]?.[0]).toBe(storeA.id);
    expect(createdEvents).toHaveLength(1);
    expect(createdEvents[0]).toMatchObject({
      rlsStoreId: storeA.id,
      storeId: storeA.id,
      slotKey: 'STORE_HOME_TOP',
      campaignId: 'house-welcome-01',
      eventType: 'IMPRESSION',
    });
    expect(createdEvents[0]?.storeId).not.toBe(storeB.id);

    // Zero PII logged on ad-events.
    const adLogCall = loggerSpy.mock.calls.find(
      (call) =>
        typeof call[0] === 'object' &&
        call[0] !== null &&
        (call[0] as Record<string, unknown>)['event'] === 'ad_event_recorded',
    );
    expect(adLogCall).toBeDefined();
    const logPayload = adLogCall?.[0] as Record<string, unknown>;
    expect(Object.keys(logPayload).sort()).toEqual([
      'campaignId',
      'event',
      'eventType',
      'slotKey',
      'storeId',
    ]);
    for (const forbiddenKey of ['phone', 'ip', 'userId', 'address', 'token']) {
      expect(logPayload[forbiddenKey]).toBeUndefined();
    }
  });
});
