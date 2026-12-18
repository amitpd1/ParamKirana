import { BadRequestException } from '@nestjs/common';
import type { FulfillmentType, UnitType } from '@paramkirana/shared';

export const DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS: readonly number[] = [250, 500, 1000];

export interface StoreDeliveryRules {
  minOrderPaise: number;
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
}

export interface CartTotalsSummary {
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  minOrderPaise: number;
  meetsMinOrder: boolean;
  shortfallForMinOrderPaise: number;
  freeDeliveryAbovePaise: number | null;
  amountForFreeDeliveryPaise: number;
}

export function isLooseUnitType(unitType: UnitType): boolean {
  return unitType === 'LOOSE_WEIGHT' || unitType === 'LOOSE_VOLUME';
}

export function getAllowedWeightSteps(
  unitType: UnitType,
  configuredSteps: readonly number[],
): readonly number[] {
  if (!isLooseUnitType(unitType)) {
    return [];
  }
  return configuredSteps.length > 0 ? configuredSteps : DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS;
}

/**
 * Computes unit price in paise for a store product and validates loose-item weight steps.
 * For LOOSE_WEIGHT / LOOSE_VOLUME items, StoreProduct.pricePaise is the per-1000g/ml rate.
 */
export function resolveCartLineUnitPricePaise(params: {
  storeProductId: string;
  pricePaise: number;
  unitType: UnitType;
  weightStepsGrams: readonly number[];
  selectedWeightGrams?: number;
}): { unitPricePaise: number; weightGrams: number | null } {
  const { storeProductId, pricePaise, unitType, weightStepsGrams, selectedWeightGrams } = params;

  if (isLooseUnitType(unitType)) {
    const allowedSteps = getAllowedWeightSteps(unitType, weightStepsGrams);
    if (selectedWeightGrams === undefined || !allowedSteps.includes(selectedWeightGrams)) {
      throw new BadRequestException({
        code: 'INVALID_WEIGHT_STEP',
        message: 'Select a valid weight option for this loose item.',
        storeProductId,
        allowedWeightStepsGrams: [...allowedSteps],
      });
    }

    const scaledPrice = Math.max(1, Math.round((pricePaise * selectedWeightGrams) / 1000));
    return {
      unitPricePaise: scaledPrice,
      weightGrams: selectedWeightGrams,
    };
  }

  if (selectedWeightGrams !== undefined) {
    throw new BadRequestException({
      code: 'WEIGHT_NOT_APPLICABLE',
      message: 'Weight selection is only supported for loose weight or volume items.',
      storeProductId,
    });
  }

  return {
    unitPricePaise: pricePaise,
    weightGrams: null,
  };
}

export function computeCartTotals(
  lineTotalsPaise: readonly number[],
  rules: StoreDeliveryRules,
  fulfillmentType: FulfillmentType,
): CartTotalsSummary {
  let subtotalPaise = 0;
  for (const lineTotal of lineTotalsPaise) {
    subtotalPaise += lineTotal;
  }

  const hasItems = lineTotalsPaise.length > 0 && subtotalPaise > 0;
  let deliveryFeePaise = 0;
  let amountForFreeDeliveryPaise = 0;

  if (fulfillmentType === 'DELIVERY' && hasItems) {
    const qualifiesForFreeDelivery =
      rules.freeDeliveryAbovePaise !== null && subtotalPaise >= rules.freeDeliveryAbovePaise;
    deliveryFeePaise = qualifiesForFreeDelivery ? 0 : Math.max(0, rules.deliveryFeePaise);
    if (rules.freeDeliveryAbovePaise !== null && !qualifiesForFreeDelivery) {
      amountForFreeDeliveryPaise = rules.freeDeliveryAbovePaise - subtotalPaise;
    }
  }

  const effectiveMinOrderPaise = fulfillmentType === 'DELIVERY' ? Math.max(0, rules.minOrderPaise) : 0;
  const meetsMinOrder = !hasItems ? effectiveMinOrderPaise === 0 : subtotalPaise >= effectiveMinOrderPaise;
  const shortfallForMinOrderPaise =
    effectiveMinOrderPaise > subtotalPaise ? effectiveMinOrderPaise - subtotalPaise : 0;

  return {
    subtotalPaise,
    deliveryFeePaise,
    totalPaise: subtotalPaise + deliveryFeePaise,
    minOrderPaise: rules.minOrderPaise,
    meetsMinOrder,
    shortfallForMinOrderPaise,
    freeDeliveryAbovePaise: rules.freeDeliveryAbovePaise,
    amountForFreeDeliveryPaise,
  };
}
