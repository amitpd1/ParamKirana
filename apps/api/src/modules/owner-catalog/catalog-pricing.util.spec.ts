import { describe, expect, it } from 'vitest';
import {
  buildPriceWarnings,
  computeDiscountedPricePaise,
  DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS,
  resolveWeightStepsForUnitType,
} from './catalog-pricing.util';

describe('catalog-pricing.util', () => {
  it('computes exact MRP at 0% discount and rounded price at flat % discount', () => {
    expect(computeDiscountedPricePaise(18_000, 0)).toBe(18_000);
    expect(computeDiscountedPricePaise(18_000, 5)).toBe(17_100);
    expect(computeDiscountedPricePaise(10_000, 10)).toBe(9_000);
    expect(computeDiscountedPricePaise(999, 7.5)).toBe(924);
  });

  it('clamps discount to [0, 50] and enforces minimum 1 paisa', () => {
    expect(computeDiscountedPricePaise(10_000, -10)).toBe(10_000);
    expect(computeDiscountedPricePaise(10_000, 90)).toBe(5_000);
    expect(computeDiscountedPricePaise(1, 50)).toBe(1);
  });

  it('flags PRICE_EXCEEDS_MRP warning only when pricePaise > mrpPaise', () => {
    expect(buildPriceWarnings(18_000, 18_000)).toEqual([]);
    expect(buildPriceWarnings(17_000, 18_000)).toEqual([]);
    expect(buildPriceWarnings(18_500, 18_000)).toEqual(['PRICE_EXCEEDS_MRP']);
  });

  it('resolves default loose weight steps and deduplicates/sorts custom steps', () => {
    expect(resolveWeightStepsForUnitType('PACKED')).toEqual([]);
    expect(resolveWeightStepsForUnitType('LOOSE_WEIGHT')).toEqual([
      ...DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS,
    ]);
    expect(resolveWeightStepsForUnitType('LOOSE_VOLUME')).toEqual([
      ...DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS,
    ]);
    expect(resolveWeightStepsForUnitType('LOOSE_WEIGHT', [1000, 250, 500, 250])).toEqual([
      250, 500, 1000,
    ]);
  });
});
