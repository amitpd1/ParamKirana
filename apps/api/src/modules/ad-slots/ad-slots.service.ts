import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AdPageType, RecordAdEventInput } from '@paramkirana/shared';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { FeatureFlagService } from '../feature-flags/feature-flag.service';

export interface StoreAdSlotView {
  slotKey: string;
  pageType: AdPageType;
  maxPerPage: number;
  houseOnly: boolean;
}

export interface RecordAdEventResult {
  recorded: boolean;
  eventId?: string;
  reason?: 'ADS_DISABLED';
}

const MAX_SLUG_LENGTH = 100;

@Injectable()
export class AdSlotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagService,
  ) {}

  async getSlotsForStorePage(
    storeId: string,
    city: string,
    pageType?: AdPageType,
  ): Promise<StoreAdSlotView[]> {
    const adsEnabled = await this.featureFlags.getBooleanFlag('ads_enabled', storeId, city, false);
    if (!adsEnabled) {
      return [];
    }

    const externalAdsEnabled = await this.featureFlags.getBooleanFlag(
      'external_ads_enabled',
      storeId,
      city,
      false,
    );

    const rows = await this.prisma.withSystem((tx) =>
      tx.adSlot.findMany({
        where: {
          enabled: true,
          ...(externalAdsEnabled ? {} : { houseOnly: true }),
          ...(pageType ? { pageType } : {}),
        },
        orderBy: [{ pageType: 'asc' }, { slotKey: 'asc' }],
      }),
    );

    const countByPageType = new Map<AdPageType, number>();
    const result: StoreAdSlotView[] = [];

    for (const row of rows) {
      if (row.maxPerPage <= 0) {
        continue;
      }
      const currentCount = countByPageType.get(row.pageType) ?? 0;
      if (currentCount >= row.maxPerPage) {
        continue;
      }
      countByPageType.set(row.pageType, currentCount + 1);
      result.push({
        slotKey: row.slotKey,
        pageType: row.pageType,
        maxPerPage: row.maxPerPage,
        houseOnly: row.houseOnly,
      });
    }

    return result;
  }

  async recordAdEvent(
    slug: string,
    input: RecordAdEventInput,
  ): Promise<RecordAdEventResult> {
    const normalizedSlug = slug.trim().toLowerCase();
    if (normalizedSlug.length === 0 || normalizedSlug.length > MAX_SLUG_LENGTH) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const store = await this.prisma.withSystem((tx) =>
      tx.store.findUnique({
        where: { slug: normalizedSlug },
        select: { id: true, city: true, status: true },
      }),
    );

    if (!store || store.status !== 'LIVE') {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const adsEnabled = await this.featureFlags.getBooleanFlag(
      'ads_enabled',
      store.id,
      store.city,
      false,
    );
    if (!adsEnabled) {
      return {
        recorded: false,
        reason: 'ADS_DISABLED',
      };
    }

    const externalAdsEnabled = await this.featureFlags.getBooleanFlag(
      'external_ads_enabled',
      store.id,
      store.city,
      false,
    );

    const slot = await this.prisma.withSystem((tx) =>
      tx.adSlot.findUnique({
        where: { slotKey: input.slotKey },
        select: { slotKey: true, enabled: true, houseOnly: true },
      }),
    );

    if (!slot || !slot.enabled) {
      throw new BadRequestException({
        code: 'INVALID_AD_SLOT',
        message: 'Ad slot is not active.',
      });
    }

    if (!slot.houseOnly && !externalAdsEnabled) {
      throw new BadRequestException({
        code: 'EXTERNAL_ADS_DISABLED',
        message: 'External ad slots are disabled.',
      });
    }

    // ad_events is protected by PostgreSQL Row-Level Security on store_id.
    const created = await this.prisma.withStore(store.id, (tx) =>
      tx.adEvent.create({
        data: {
          storeId: store.id,
          slotKey: input.slotKey,
          campaignId: input.campaignId ?? null,
          eventType: input.eventType,
        },
        select: { id: true },
      }),
    );

    appLogger.info(
      {
        event: 'ad_event_recorded',
        storeId: store.id,
        slotKey: input.slotKey,
        eventType: input.eventType,
        ...(input.campaignId ? { campaignId: input.campaignId } : {}),
      },
      'Contextual ad event recorded',
    );

    return {
      recorded: true,
      eventId: created.id,
    };
  }
}
