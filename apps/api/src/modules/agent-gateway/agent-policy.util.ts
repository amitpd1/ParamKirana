import { createHash } from 'node:crypto';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  AGENT_POLICY_BOUNDS,
  type AgentExecuteRequest,
  DEFAULT_STORE_HOURS,
  type StoreHours,
  StoreHoursSchema,
} from '@paramkirana/shared';

const DAY_KEYS: readonly (keyof StoreHours)[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
] as const;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Stable SHA-256 of what the owner actually confirmed (tool, arguments, high-risk
 * override). Used to reject an agentActionId that is reused for a different request.
 */
export function computeRequestFingerprint(req: AgentExecuteRequest): string {
  const material = canonicalJson({
    toolName: req.toolName,
    arguments: req.arguments,
    highRiskOverride: req.highRiskOverride,
  });
  return createHash('sha256').update(material).digest('hex');
}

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

export function applyStoreHoursUpdate(
  existingHoursJson: unknown,
  update: {
    dayOfWeek: number | 'ALL';
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  },
): { before: StoreHours; after: StoreHours } {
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
