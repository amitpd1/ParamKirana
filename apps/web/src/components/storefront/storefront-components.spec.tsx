import { RecordAdEventSchema } from '@paramkirana/shared';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type {
  ReorderResponse,
  StoreAdSlotView,
  StorefrontCatalogItem,
  StorefrontProfile,
} from '@/lib/api-types';
import { clampFulfillmentType, createEmptyCart } from '@/lib/cart-storage';
import { resolveThemePalette } from '@/lib/theme';
import { AdSlotContainer, buildAdEventPayload } from './AdSlotContainer';
import { LooseWeightModal } from './LooseWeightModal';
import { ProductCard } from './ProductCard';
import { buildCartFromReorder } from './StorefrontClient';

function makeProduct(overrides: Partial<StorefrontCatalogItem> = {}): StorefrontCatalogItem {
  return {
    id: 'sp-toor-dal',
    storeId: 'store-1',
    masterProductId: 'mp-1',
    categoryId: 'cat-1',
    category: {
      id: 'cat-1',
      slug: 'staples',
      nameEn: 'Staples',
      nameKn: 'ದವಸ ಧಾನ್ಯಗಳು',
    },
    brand: 'Local Select',
    nameEn: 'Toor Dal',
    nameKn: 'ತೊಗರಿ ಬೇಳೆ',
    imageUrl: 'https://cdn.paramkirana.in/dal.webp',
    unitType: 'LOOSE_WEIGHT',
    packSizeLabel: null,
    netQuantityLabel: 'Loose per kg',
    variantLabel: null,
    countryOfOrigin: 'India',
    manufacturer: null,
    pricePaise: 16_000,
    mrpPaise: 18_000,
    weightStepsGrams: [250, 500, 1000],
    attributesJson: null,
    inStock: true,
    isFeatured: true,
    ...overrides,
  };
}

describe('storefront UI components', () => {
  it('AdSlotContainer renders nothing while ads_enabled is false and fixed height when active', () => {
    const slots: StoreAdSlotView[] = [
      { slotKey: 'STORE_HOME_TOP', pageType: 'STORE_HOME', maxPerPage: 1, houseOnly: true },
    ];

    const disabledMarkup = renderToStaticMarkup(
      React.createElement(AdSlotContainer, {
        storeSlug: 'ravi-stores',
        slotKey: 'STORE_HOME_TOP',
        featureFlags: { ads_enabled: false },
        adSlots: slots,
        locale: 'en',
      }),
    );
    expect(disabledMarkup).toBe('');

    const enabledMarkup = renderToStaticMarkup(
      React.createElement(AdSlotContainer, {
        storeSlug: 'ravi-stores',
        slotKey: 'STORE_HOME_TOP',
        featureFlags: { ads_enabled: true },
        adSlots: slots,
        locale: 'en',
      }),
    );
    expect(enabledMarkup).toContain('data-testid="ad-slot-STORE_HOME_TOP"');
    expect(enabledMarkup).toContain('h-24');
    expect(enabledMarkup).toContain('Direct from your neighbourhood kirana');
  });

  it('ProductCard renders Legal Metrology net quantity, MRP strike-through, Indian ₹ price, and out-of-stock state', () => {
    const packedProduct = makeProduct({
      id: 'sp-atta',
      nameEn: 'Aashirvaad Atta',
      nameKn: 'ಆಶೀರ್ವಾದ್ ಗೋಧಿ ಹಿಟ್ಟು',
      unitType: 'PACKED',
      netQuantityLabel: '5 kg',
      pricePaise: 24_500,
      mrpPaise: 28_000,
      weightStepsGrams: [],
    });

    const markup = renderToStaticMarkup(
      React.createElement(ProductCard, {
        product: packedProduct,
        locale: 'en',
        quantityInCart: 0,
        onAddUnit: vi.fn(),
        onDecrementUnit: vi.fn(),
        onOpenLooseSelector: vi.fn(),
      }),
    );
    expect(markup).toContain('Aashirvaad Atta');
    expect(markup).toContain('5 kg');
    expect(markup).toContain('Origin: India');
    expect(markup).toContain('₹245');
    expect(markup).toContain('MRP ₹280');
    expect(markup).toContain('line-through');

    const outOfStockMarkup = renderToStaticMarkup(
      React.createElement(ProductCard, {
        product: makeProduct({ inStock: false }),
        locale: 'en',
        quantityInCart: 0,
        onAddUnit: vi.fn(),
        onDecrementUnit: vi.fn(),
        onOpenLooseSelector: vi.fn(),
      }),
    );
    expect(outOfStockMarkup).toContain('Out of stock');
  });

  it('LooseWeightModal renders weight chips with calculated Indian ₹ prices', () => {
    const markup = renderToStaticMarkup(
      React.createElement(LooseWeightModal, {
        product: makeProduct({ pricePaise: 16_000, weightStepsGrams: [250, 500, 1000] }),
        cart: createEmptyCart('ravi-stores', 'PICKUP'),
        locale: 'en',
        onSelectWeight: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(markup).toContain('250 g');
    expect(markup).toContain('₹40');
    expect(markup).toContain('500 g');
    expect(markup).toContain('₹80');
    expect(markup).toContain('1 kg');
    expect(markup).toContain('₹160');
  });

  it('builds strict RecordAdEventSchema-compliant ad event payloads with zero extra keys', () => {
    const impression = buildAdEventPayload('STORE_HOME_TOP', 'IMPRESSION');
    const click = buildAdEventPayload('STORE_HOME_TOP', 'CLICK');

    expect(RecordAdEventSchema.safeParse(impression).success).toBe(true);
    expect(RecordAdEventSchema.safeParse(click).success).toBe(true);
    expect(Object.keys(impression)).toEqual(['slotKey', 'eventType']);
  });

  it('clamps reorder fulfillment, preserves LOOSE_VOLUME unitType, and rejects cross-store reorders', () => {
    const profile: StorefrontProfile = {
      id: 'store-1',
      slug: 'ravi-stores',
      vertical: 'GROCERY',
      name: 'Ravi Stores',
      tagline: null,
      logoUrl: null,
      bannerUrl: null,
      themePaletteKey: 'emerald',
      theme: resolveThemePalette('emerald'),
      addressLine: '12 Main Rd',
      landmark: null,
      city: 'Bengaluru',
      pincode: '560041',
      lat: null,
      lng: null,
      fssaiNumber: null,
      isOpenNow: true,
      hours: null,
      deliveryRules: {
        supportsPickup: true,
        supportsDelivery: false,
        deliveryPincodes: [],
        minOrderPaise: 0,
        deliveryFeePaise: 0,
        freeDeliveryAbovePaise: null,
      },
      upi: { upiId: null, upiPayeeName: null },
      contact: { phone: '+919876543210', whatsappOptIn: false, whatsappNumber: null },
      defaultLanguage: 'en',
      featureFlags: {},
      adSlots: [],
      categories: [],
    };

    expect(clampFulfillmentType('DELIVERY', profile.deliveryRules)).toBe('PICKUP');

    const oilCatalogItem = makeProduct({
      id: 'sp-oil',
      nameEn: 'Groundnut Oil',
      unitType: 'LOOSE_VOLUME',
    });

    const reorder: ReorderResponse = {
      storeId: 'store-1',
      storeSlug: 'ravi-stores',
      fulfillmentType: 'DELIVERY',
      availableItems: [
        {
          storeProductId: 'sp-oil',
          nameEn: 'Groundnut Oil',
          nameKn: null,
          quantity: 1,
          selectedWeightGrams: 500,
          previousUnitPricePaise: 10_000,
          currentUnitPricePaise: 10_500,
          lineTotalPaise: 10_500,
          priceChanged: true,
          priceDeltaPaise: 500,
        },
      ],
      unavailableItems: [],
      priceChangedItems: [],
      totals: {
        subtotalPaise: 10_500,
        deliveryFeePaise: 0,
        totalPaise: 10_500,
        minOrderPaise: 0,
        meetsMinOrder: true,
        shortfallForMinOrderPaise: 0,
        freeDeliveryAbovePaise: null,
        amountForFreeDeliveryPaise: 0,
      },
    };

    const cart = buildCartFromReorder(profile, reorder, [oilCatalogItem]);
    expect(cart).not.toBeNull();
    expect(cart?.fulfillmentType).toBe('PICKUP');
    expect(cart?.items[0]?.unitType).toBe('LOOSE_VOLUME');

    const crossStoreCart = buildCartFromReorder(
      profile,
      { ...reorder, storeSlug: 'other-store' },
      [oilCatalogItem],
    );
    expect(crossStoreCart).toBeNull();
  });
});
