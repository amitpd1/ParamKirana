import { describe, expect, it } from 'vitest';
import {
  buildCartLineKey,
  calculateLooseItemPricePaise,
  clearStoreCart,
  computeLocalCartTotals,
  createEmptyCart,
  getAllowedWeightSteps,
  getCartItemCount,
  readStoreCart,
  setCartFulfillmentType,
  setCartItemQuantity,
  type StorageLike,
  toUpsertCartInput,
  upsertCartItem,
  writeStoreCart,
} from './cart-storage';

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('loose-weight price calculation', () => {
  it('calculates scaled paise accurately for 250g, 500g, 1000g, and odd rates', () => {
    // ₹160/kg = 16000 paise
    expect(calculateLooseItemPricePaise(16_000, 250)).toBe(4_000);
    expect(calculateLooseItemPricePaise(16_000, 500)).toBe(8_000);
    expect(calculateLooseItemPricePaise(16_000, 1000)).toBe(16_000);
    // Rounding parity with Math.max(1, Math.round((rate * weight) / 1000))
    expect(calculateLooseItemPricePaise(13_333, 250)).toBe(3_333);
    expect(calculateLooseItemPricePaise(1, 250)).toBe(1);
    expect(calculateLooseItemPricePaise(0, 500)).toBe(0);
  });

  it('falls back to default [250, 500, 1000] steps for loose items when unconfigured', () => {
    expect(getAllowedWeightSteps('LOOSE_WEIGHT', [])).toEqual([250, 500, 1000]);
    expect(getAllowedWeightSteps('LOOSE_VOLUME', [500, 1000])).toEqual([500, 1000]);
    expect(getAllowedWeightSteps('PACKED', [250, 500])).toEqual([]);
  });
});

describe('single-store cart isolation and totals', () => {
  it('isolates carts strictly per storeSlug in localStorage', () => {
    const storage = createMemoryStorage();

    let raviCart = createEmptyCart('ravi-stores', 'PICKUP');
    raviCart = upsertCartItem(
      raviCart,
      {
        storeProductId: 'sp-ravi-dal',
        nameEn: 'Toor Dal',
        nameKn: 'ತೊಗರಿ ಬೇಳೆ',
        imageUrl: null,
        unitType: 'LOOSE_WEIGHT',
        packSizeLabel: null,
        netQuantityLabel: null,
        unitPricePaise: 8_000,
        mrpPaise: 9_000,
        selectedWeightGrams: 500,
      },
      2,
    );
    writeStoreCart(raviCart, storage);

    let kaveriCart = createEmptyCart('kaveri-mart', 'DELIVERY');
    kaveriCart = upsertCartItem(
      kaveriCart,
      {
        storeProductId: 'sp-kaveri-milk',
        nameEn: 'Nandini Milk',
        nameKn: null,
        imageUrl: null,
        unitType: 'PACKED',
        packSizeLabel: '500 ml',
        netQuantityLabel: '500 ml',
        unitPricePaise: 2_400,
        mrpPaise: 2_400,
        selectedWeightGrams: null,
      },
      1,
    );
    writeStoreCart(kaveriCart, storage);

    const loadedRavi = readStoreCart('ravi-stores', 'PICKUP', storage);
    const loadedKaveri = readStoreCart('kaveri-mart', 'PICKUP', storage);
    const loadedFresh = readStoreCart('lakshmi-provisions', 'PICKUP', storage);

    expect(loadedRavi.storeSlug).toBe('ravi-stores');
    expect(loadedRavi.items).toHaveLength(1);
    expect(loadedRavi.items[0]?.storeProductId).toBe('sp-ravi-dal');
    expect(loadedRavi.items[0]?.selectedWeightGrams).toBe(500);
    expect(loadedRavi.items[0]?.quantity).toBe(2);

    expect(loadedKaveri.storeSlug).toBe('kaveri-mart');
    expect(loadedKaveri.fulfillmentType).toBe('DELIVERY');
    expect(loadedKaveri.items).toHaveLength(1);
    expect(loadedKaveri.items[0]?.storeProductId).toBe('sp-kaveri-milk');

    expect(loadedFresh.items).toHaveLength(0);

    // Clearing Store A never touches Store B
    clearStoreCart('ravi-stores', 'PICKUP', storage);
    expect(readStoreCart('ravi-stores', 'PICKUP', storage).items).toHaveLength(0);
    expect(readStoreCart('kaveri-mart', 'PICKUP', storage).items).toHaveLength(1);
  });

  it('rejects tampered storage payloads with mismatched storeSlug', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      'pk:cart:v1:store-a',
      JSON.stringify({
        storeSlug: 'store-b',
        fulfillmentType: 'DELIVERY',
        items: [
          {
            lineKey: 'sp-b:unit',
            storeProductId: 'sp-b',
            nameEn: 'Cross Store Item',
            nameKn: null,
            imageUrl: null,
            unitType: 'PACKED',
            packSizeLabel: null,
            netQuantityLabel: null,
            unitPricePaise: 1_000,
            mrpPaise: 1_000,
            quantity: 1,
            selectedWeightGrams: null,
          },
        ],
      }),
    );

    const loaded = readStoreCart('store-a', 'PICKUP', storage);
    expect(loaded.storeSlug).toBe('store-a');
    expect(loaded.items).toHaveLength(0);
  });

  it('keeps distinct weight variants of the same loose product as separate cart lines', () => {
    let cart = createEmptyCart('ravi-stores', 'PICKUP');
    const baseItem = {
      storeProductId: 'sp-dal',
      nameEn: 'Toor Dal',
      nameKn: null,
      imageUrl: null,
      unitType: 'LOOSE_WEIGHT' as const,
      packSizeLabel: null,
      netQuantityLabel: null,
      mrpPaise: 10_000,
    };

    cart = upsertCartItem(cart, { ...baseItem, unitPricePaise: 4_000, selectedWeightGrams: 250 }, 1);
    cart = upsertCartItem(cart, { ...baseItem, unitPricePaise: 8_000, selectedWeightGrams: 500 }, 2);

    expect(cart.items).toHaveLength(2);
    expect(getCartItemCount(cart)).toBe(3);

    const key250 = buildCartLineKey('sp-dal', 250);
    cart = setCartItemQuantity(cart, key250, 0);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.selectedWeightGrams).toBe(500);

    const apiInput = toUpsertCartInput(cart);
    expect(apiInput).toEqual({
      fulfillmentType: 'PICKUP',
      items: [{ storeProductId: 'sp-dal', quantity: 2, selectedWeightGrams: 500 }],
    });
  });

  it('computes pickup zero fee, delivery fee, free delivery threshold, and min order shortfall', () => {
    const rules = {
      minOrderPaise: 20_000,
      deliveryFeePaise: 2_500,
      freeDeliveryAbovePaise: 50_000,
    };

    let cart = createEmptyCart('ravi-stores', 'DELIVERY');
    cart = upsertCartItem(
      cart,
      {
        storeProductId: 'sp-1',
        nameEn: 'Atta',
        nameKn: null,
        imageUrl: null,
        unitType: 'PACKED',
        packSizeLabel: '5 kg',
        netQuantityLabel: '5 kg',
        unitPricePaise: 15_000,
        mrpPaise: 18_000,
        selectedWeightGrams: null,
      },
      1,
    );

    const belowMin = computeLocalCartTotals(cart.items, rules, 'DELIVERY');
    expect(belowMin.subtotalPaise).toBe(15_000);
    expect(belowMin.deliveryFeePaise).toBe(2_500);
    expect(belowMin.totalPaise).toBe(17_500);
    expect(belowMin.meetsMinOrder).toBe(false);
    expect(belowMin.shortfallForMinOrderPaise).toBe(5_000);
    expect(belowMin.amountForFreeDeliveryPaise).toBe(35_000);

    // Pickup always has ₹0 delivery fee and ₹0 min order
    const pickupTotals = computeLocalCartTotals(
      cart.items,
      rules,
      setCartFulfillmentType(cart, 'PICKUP').fulfillmentType,
    );
    expect(pickupTotals.deliveryFeePaise).toBe(0);
    expect(pickupTotals.totalPaise).toBe(15_000);
    expect(pickupTotals.meetsMinOrder).toBe(true);
    expect(pickupTotals.shortfallForMinOrderPaise).toBe(0);

    // Reaching ₹500 unlocks free delivery
    const highQtyCart = setCartItemQuantity(cart, buildCartLineKey('sp-1', null), 4);
    const freeDeliveryTotals = computeLocalCartTotals(highQtyCart.items, rules, 'DELIVERY');
    expect(freeDeliveryTotals.subtotalPaise).toBe(60_000);
    expect(freeDeliveryTotals.deliveryFeePaise).toBe(0);
    expect(freeDeliveryTotals.totalPaise).toBe(60_000);
    expect(freeDeliveryTotals.amountForFreeDeliveryPaise).toBe(0);
  });
});
