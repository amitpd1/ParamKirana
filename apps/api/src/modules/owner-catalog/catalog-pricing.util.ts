export const DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS = [250, 500, 1000] as const;

export type PriceWarningCode = 'PRICE_EXCEEDS_MRP';

export function computeDiscountedPricePaise(mrpPaise: number, discountPercent: number): number {
  if (mrpPaise <= 0) {
    throw new Error('mrpPaise must be a positive integer');
  }
  const clampedDiscount = Math.min(Math.max(discountPercent, 0), 50);
  const discounted = Math.round(mrpPaise * (1 - clampedDiscount / 100));
  return Math.max(1, discounted);
}

export function buildPriceWarnings(pricePaise: number, mrpPaise: number): PriceWarningCode[] {
  if (mrpPaise > 0 && pricePaise > mrpPaise) {
    return ['PRICE_EXCEEDS_MRP'];
  }
  return [];
}

export function resolveWeightStepsForUnitType(
  unitType: string,
  requestedSteps?: readonly number[],
): number[] {
  if (requestedSteps && requestedSteps.length > 0) {
    const uniqueSorted = Array.from(new Set(requestedSteps)).sort((a, b) => a - b);
    return uniqueSorted;
  }
  if (unitType === 'LOOSE_WEIGHT' || unitType === 'LOOSE_VOLUME') {
    return [...DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS];
  }
  return [];
}
