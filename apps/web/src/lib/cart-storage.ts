import { UNIT_TYPES, type FulfillmentType, type UnitType, type UpsertCartInput } from '@paramkirana/shared';
import type { CartTotalsSummary, StorefrontProfile } from './api-types';
import { normalizeStoreSlugParam } from './storefront-data';

export const DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS: readonly number[] = [250, 500, 1000];
const CART_STORAGE_PREFIX = 'pk:cart:v1:';
const MAX_LINE_QUANTITY = 99;
const MAX_CART_LINES = 100;
const VALID_UNIT_TYPES = new Set<string>(UNIT_TYPES);

export function clampFulfillmentType(
  requested: FulfillmentType,
  rules: Pick<StorefrontProfile['deliveryRules'], 'supportsPickup' | 'supportsDelivery'>,
): FulfillmentType {
  if (requested === 'DELIVERY' && !rules.supportsDelivery && rules.supportsPickup) {
    return 'PICKUP';
  }
  if (requested === 'PICKUP' && !rules.supportsPickup && rules.supportsDelivery) {
    return 'DELIVERY';
  }
  return requested;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoredCartItem {
  lineKey: string;
  storeProductId: string;
  nameEn: string;
  nameKn: string | null;
  imageUrl: string | null;
  unitType: UnitType;
  packSizeLabel: string | null;
  netQuantityLabel: string | null;
  unitPricePaise: number;
  mrpPaise: number;
  quantity: number;
  selectedWeightGrams: number | null;
}

export interface StoredCartState {
  storeSlug: string;
  fulfillmentType: FulfillmentType;
  items: StoredCartItem[];
  updatedAt: string;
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
  const validSteps = configuredSteps.filter((step) => Number.isInteger(step) && step > 0);
  return validSteps.length > 0 ? validSteps : DEFAULT_LOOSE_WEIGHT_STEPS_GRAMS;
}

/**
 * Mirrors `apps/api/src/modules/cart/cart-pricing.util.ts` so UI previews match server totals
 * to the exact paisa. `pricePerThousandPaise` is the store rate per 1000 g (or 1000 ml).
 */
export function calculateLooseItemPricePaise(
  pricePerThousandPaise: number,
  selectedWeightGrams: number,
): number {
  if (!Number.isFinite(pricePerThousandPaise) || pricePerThousandPaise <= 0) {
    return 0;
  }
  if (!Number.isFinite(selectedWeightGrams) || selectedWeightGrams <= 0) {
    return 0;
  }
  return Math.max(1, Math.round((pricePerThousandPaise * selectedWeightGrams) / 1000));
}

export function buildCartLineKey(
  storeProductId: string,
  selectedWeightGrams: number | null | undefined,
): string {
  return `${storeProductId}:${selectedWeightGrams ?? 'unit'}`;
}

export function getCartStorageKey(storeSlug: string): string {
  const normalized = normalizeStoreSlugParam(storeSlug);
  if (!normalized) {
    throw new Error('INVALID_STORE_SLUG');
  }
  return `${CART_STORAGE_PREFIX}${normalized}`;
}

export function createEmptyCart(
  storeSlug: string,
  defaultFulfillment: FulfillmentType = 'PICKUP',
): StoredCartState {
  const normalized = normalizeStoreSlugParam(storeSlug) ?? storeSlug.trim().toLowerCase();
  return {
    storeSlug: normalized,
    fulfillmentType: defaultFulfillment,
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

function getBrowserStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isValidStoredCartItem(candidate: unknown): candidate is StoredCartItem {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const item = candidate as Partial<StoredCartItem>;
  const validWeight =
    item.selectedWeightGrams === null ||
    (typeof item.selectedWeightGrams === 'number' &&
      Number.isInteger(item.selectedWeightGrams) &&
      item.selectedWeightGrams > 0);
  if (
    typeof item.lineKey !== 'string' ||
    typeof item.storeProductId !== 'string' ||
    typeof item.unitType !== 'string' ||
    !VALID_UNIT_TYPES.has(item.unitType) ||
    !validWeight
  ) {
    return false;
  }
  const expectedLineKey = buildCartLineKey(item.storeProductId, item.selectedWeightGrams ?? null);
  return (
    item.lineKey === expectedLineKey &&
    typeof item.nameEn === 'string' &&
    typeof item.unitPricePaise === 'number' &&
    Number.isFinite(item.unitPricePaise) &&
    item.unitPricePaise >= 0 &&
    typeof item.mrpPaise === 'number' &&
    Number.isFinite(item.mrpPaise) &&
    typeof item.quantity === 'number' &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0 &&
    item.quantity <= MAX_LINE_QUANTITY
  );
}

export function readStoreCart(
  storeSlug: string,
  defaultFulfillment: FulfillmentType = 'PICKUP',
  storage?: StorageLike | null,
): StoredCartState {
  const normalized = normalizeStoreSlugParam(storeSlug);
  if (!normalized) {
    return createEmptyCart(storeSlug, defaultFulfillment);
  }
  const store = getBrowserStorage(storage);
  if (!store) {
    return createEmptyCart(normalized, defaultFulfillment);
  }

  try {
    const raw = store.getItem(`${CART_STORAGE_PREFIX}${normalized}`);
    if (!raw) {
      return createEmptyCart(normalized, defaultFulfillment);
    }
    const parsed = JSON.parse(raw) as Partial<StoredCartState>;
    // Enforce single-store isolation: reject mismatched slug payloads.
    if (parsed.storeSlug !== normalized || !Array.isArray(parsed.items)) {
      return createEmptyCart(normalized, defaultFulfillment);
    }
    const fulfillmentType: FulfillmentType =
      parsed.fulfillmentType === 'DELIVERY' || parsed.fulfillmentType === 'PICKUP'
        ? parsed.fulfillmentType
        : defaultFulfillment;
    const validItems = parsed.items.filter(isValidStoredCartItem).slice(0, MAX_CART_LINES);
    return {
      storeSlug: normalized,
      fulfillmentType,
      items: validItems,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createEmptyCart(normalized, defaultFulfillment);
  }
}

export function writeStoreCart(
  cart: StoredCartState,
  storage?: StorageLike | null,
): StoredCartState {
  const normalized = normalizeStoreSlugParam(cart.storeSlug);
  if (!normalized) {
    return cart;
  }
  const next: StoredCartState = {
    ...cart,
    storeSlug: normalized,
    updatedAt: new Date().toISOString(),
  };
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.setItem(`${CART_STORAGE_PREFIX}${normalized}`, JSON.stringify(next));
    } catch {
      // Ignore quota / private browsing write failures cleanly.
    }
  }
  return next;
}

export function clearStoreCart(
  storeSlug: string,
  defaultFulfillment: FulfillmentType = 'PICKUP',
  storage?: StorageLike | null,
): StoredCartState {
  const normalized = normalizeStoreSlugParam(storeSlug);
  const store = getBrowserStorage(storage);
  if (normalized && store) {
    try {
      store.removeItem(`${CART_STORAGE_PREFIX}${normalized}`);
    } catch {
      // Ignore storage failures.
    }
  }
  return createEmptyCart(normalized ?? storeSlug, defaultFulfillment);
}

export function upsertCartItem(
  cart: StoredCartState,
  item: Omit<StoredCartItem, 'lineKey' | 'quantity'>,
  deltaQuantity = 1,
): StoredCartState {
  const lineKey = buildCartLineKey(item.storeProductId, item.selectedWeightGrams);
  const existingIndex = cart.items.findIndex((entry) => entry.lineKey === lineKey);

  if (existingIndex === -1) {
    if (deltaQuantity <= 0) {
      return cart;
    }
    const qty = Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.trunc(deltaQuantity)));
    return {
      ...cart,
      items: [...cart.items, { ...item, lineKey, quantity: qty }],
      updatedAt: new Date().toISOString(),
    };
  }

  const existing = cart.items[existingIndex];
  if (!existing) {
    return cart;
  }
  const nextQty = Math.min(MAX_LINE_QUANTITY, existing.quantity + Math.trunc(deltaQuantity));
  if (nextQty <= 0) {
    return {
      ...cart,
      items: cart.items.filter((entry) => entry.lineKey !== lineKey),
      updatedAt: new Date().toISOString(),
    };
  }

  const nextItems = [...cart.items];
  nextItems[existingIndex] = {
    ...item,
    lineKey,
    quantity: nextQty,
  };
  return {
    ...cart,
    items: nextItems,
    updatedAt: new Date().toISOString(),
  };
}

export function setCartItemQuantity(
  cart: StoredCartState,
  lineKey: string,
  quantity: number,
): StoredCartState {
  const normalizedQty = Math.min(MAX_LINE_QUANTITY, Math.trunc(quantity));
  if (normalizedQty <= 0) {
    return {
      ...cart,
      items: cart.items.filter((entry) => entry.lineKey !== lineKey),
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    ...cart,
    items: cart.items.map((entry) =>
      entry.lineKey === lineKey ? { ...entry, quantity: normalizedQty } : entry,
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function setCartFulfillmentType(
  cart: StoredCartState,
  fulfillmentType: FulfillmentType,
): StoredCartState {
  if (cart.fulfillmentType === fulfillmentType) {
    return cart;
  }
  return {
    ...cart,
    fulfillmentType,
    updatedAt: new Date().toISOString(),
  };
}

export function getCartItemCount(cart: StoredCartState): number {
  let count = 0;
  for (const item of cart.items) {
    count += item.quantity;
  }
  return count;
}

export function getProductQuantityInCart(cart: StoredCartState, storeProductId: string): number {
  let count = 0;
  for (const item of cart.items) {
    if (item.storeProductId === storeProductId) {
      count += item.quantity;
    }
  }
  return count;
}

export function computeLocalCartTotals(
  items: readonly StoredCartItem[],
  rules: Pick<
    StorefrontProfile['deliveryRules'],
    'minOrderPaise' | 'deliveryFeePaise' | 'freeDeliveryAbovePaise'
  >,
  fulfillmentType: FulfillmentType,
): CartTotalsSummary {
  let subtotalPaise = 0;
  for (const item of items) {
    subtotalPaise += item.unitPricePaise * item.quantity;
  }

  const hasItems = items.length > 0 && subtotalPaise > 0;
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

  const effectiveMinOrderPaise =
    fulfillmentType === 'DELIVERY' ? Math.max(0, rules.minOrderPaise) : 0;
  const meetsMinOrder = !hasItems
    ? effectiveMinOrderPaise === 0
    : subtotalPaise >= effectiveMinOrderPaise;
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

export function toUpsertCartInput(cart: StoredCartState): UpsertCartInput {
  return {
    fulfillmentType: cart.fulfillmentType,
    items: cart.items.map((item) => ({
      storeProductId: item.storeProductId,
      quantity: item.quantity,
      ...(item.selectedWeightGrams !== null
        ? { selectedWeightGrams: item.selectedWeightGrams }
        : {}),
    })),
  };
}
