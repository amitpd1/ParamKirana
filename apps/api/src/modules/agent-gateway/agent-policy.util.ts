import { UnprocessableEntityException } from '@nestjs/common';
import {
  AGENT_POLICY_BOUNDS,
  DEFAULT_STORE_HOURS,
  type StoreHours,
  StoreHoursSchema,
} from '@paramkirana/shared';

export const LOOSE_MIN_WEIGHT_GRAMS = 100;
export const LOOSE_MAX_WEIGHT_GRAMS = 10_000;

const DAY_KEYS: readonly (keyof StoreHours)[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
] as const;

export function calculatePriceDeltaPercent(
  currentPricePaise: number,
  proposedPricePaise: number,
): number {
  if (currentPricePaise <= 0) {
    return 100;
  }
  const raw = (Math.abs(proposedPricePaise - currentPricePaise) / currentPricePaise) * 100;
  return Math.round(raw * 100) / 100;
}

export function assertPriceWithinPolicy(params: {
  itemId: string;
  itemName: string;
  currentPricePaise?: number;
  proposedPricePaise: number;
  mrpPaise: number;
  highRiskOverride: boolean;
  highRiskThresholdPercent?: number;
}): void {
  const {
    itemId,
    itemName,
    currentPricePaise,
    proposedPricePaise,
    mrpPaise,
    highRiskOverride,
    highRiskThresholdPercent = AGENT_POLICY_BOUNDS.singleItemHighRiskDeltaPercent,
  } = params;

  if (!Number.isInteger(proposedPricePaise) || proposedPricePaise <= 0) {
    throw new UnprocessableEntityException({
      code: 'INVALID_PRICE',
      itemId,
      itemName,
      proposedPricePaise,
      message: 'Price must be a positive integer in paise.',
    });
  }

  if (proposedPricePaise > mrpPaise) {
    throw new UnprocessableEntityException({
      code: 'PRICE_EXCEEDS_MRP',
      itemId,
      itemName,
      proposedPricePaise,
      mrpPaise,
      message: `Proposed price (${proposedPricePaise} paise) exceeds MRP (${mrpPaise} paise) for '${itemName}'.`,
    });
  }

  if (currentPricePaise !== undefined && currentPricePaise > 0) {
    const deltaPercent = calculatePriceDeltaPercent(currentPricePaise, proposedPricePaise);
    if (deltaPercent > highRiskThresholdPercent && !highRiskOverride) {
      throw new UnprocessableEntityException({
        code: 'HIGH_RISK_CONFIRMATION_REQUIRED',
        itemId,
        itemName,
        currentPricePaise,
        proposedPricePaise,
        deltaPercent,
        thresholdPercent: highRiskThresholdPercent,
        message: `Price change of ${deltaPercent}% exceeds ${highRiskThresholdPercent}% threshold and requires highRiskOverride confirmation.`,
      });
    }
  }
}

export function computeAdjustedPricePaise(
  currentPricePaise: number,
  adjustmentType: 'PERCENT' | 'FLAT_PAISE',
  delta: number,
): number {
  if (adjustmentType === 'PERCENT') {
    return Math.round(currentPricePaise * (1 + delta / 100));
  }
  return Math.round(currentPricePaise + delta);
}

export function normalizeLooseWeightSteps(weightStepsGrams: number[]): number[] {
  const unique = Array.from(new Set(weightStepsGrams)).sort((a, b) => a - b);
  for (const step of unique) {
    if (
      !Number.isInteger(step) ||
      step < LOOSE_MIN_WEIGHT_GRAMS ||
      step > LOOSE_MAX_WEIGHT_GRAMS
    ) {
      throw new UnprocessableEntityException({
        code: 'INVALID_WEIGHT_STEPS',
        step,
        minGrams: LOOSE_MIN_WEIGHT_GRAMS,
        maxGrams: LOOSE_MAX_WEIGHT_GRAMS,
        message: `Loose weight step ${step}g must be between ${LOOSE_MIN_WEIGHT_GRAMS}g and ${LOOSE_MAX_WEIGHT_GRAMS}g.`,
      });
    }
  }
  return unique;
}

export function applyStoreHoursUpdate(
  existingHoursJson: unknown,
  update: {
    dayOfWeek: number | 'ALL';
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  },
): { before: StoreHours; after: StoreHours } {
  if (!update.isClosed && update.openTime >= update.closeTime) {
    throw new UnprocessableEntityException({
      code: 'INVALID_STORE_HOURS',
      openTime: update.openTime,
      closeTime: update.closeTime,
      message: 'openTime must be earlier than closeTime when the store is open.',
    });
  }

  const parsedExisting = StoreHoursSchema.safeParse(existingHoursJson);
  const before: StoreHours = parsedExisting.success
    ? parsedExisting.data
    : { ...DEFAULT_STORE_HOURS };

  const after: StoreHours = {
    mon: { ...before.mon },
    tue: { ...before.tue },
    wed: { ...before.wed },
    thu: { ...before.thu },
    fri: { ...before.fri },
    sat: { ...before.sat },
    sun: { ...before.sun },
  };

  const dayPatch = {
    open: !update.isClosed,
    openTime: update.openTime,
    closeTime: update.closeTime,
  };

  if (update.dayOfWeek === 'ALL') {
    for (const key of DAY_KEYS) {
      after[key] = { ...dayPatch };
    }
  } else {
    const key = DAY_KEYS[update.dayOfWeek];
    if (!key) {
      throw new UnprocessableEntityException({
        code: 'INVALID_DAY_OF_WEEK',
        dayOfWeek: update.dayOfWeek,
        message: 'dayOfWeek must be 0..6 or "ALL".',
      });
    }
    after[key] = { ...dayPatch };
  }

  return { before, after };
}
