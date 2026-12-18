'use client';

import type { FulfillmentType, UnitType } from '@paramkirana/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import type {
  ReorderResponse,
  StorefrontCatalogItem,
  StorefrontCatalogResponse,
  StorefrontProfile,
} from '@/lib/api-types';
import {
  buildCartLineKey,
  calculateLooseItemPricePaise,
  clampFulfillmentType,
  clearStoreCart,
  computeLocalCartTotals,
  createEmptyCart,
  getProductQuantityInCart,
  readStoreCart,
  setCartFulfillmentType,
  setCartItemQuantity,
  type StoredCartState,
  upsertCartItem,
  writeStoreCart,
} from '@/lib/cart-storage';
import { type SupportedLocale, createTranslator, normalizeLocale } from '@/lib/i18n';
import { AdSlotContainer } from './AdSlotContainer';
import { CartDrawer } from './CartDrawer';
import { LooseWeightModal } from './LooseWeightModal';
import { ProductCard } from './ProductCard';
import { ReorderBanner } from './ReorderBanner';
import { StoreHeader } from './StoreHeader';

const SEARCH_DEBOUNCE_MS = 300;
const CATALOG_PAGE_LIMIT = 24;

export interface StorefrontClientProps {
  profile: StorefrontProfile;
  initialCatalog: StorefrontCatalogResponse | null;
}

function resolveDefaultFulfillment(profile: StorefrontProfile): FulfillmentType {
  return clampFulfillmentType('PICKUP', profile.deliveryRules);
}

export function buildCartFromReorder(
  profile: StorefrontProfile,
  reorder: ReorderResponse,
  knownCatalogItems: readonly StorefrontCatalogItem[],
): StoredCartState | null {
  if (reorder.storeSlug !== profile.slug) {
    return null;
  }

  const catalogById = new Map<string, StorefrontCatalogItem>();
  for (const catalogItem of knownCatalogItems) {
    catalogById.set(catalogItem.id, catalogItem);
  }

  const fulfillmentType = clampFulfillmentType(reorder.fulfillmentType, profile.deliveryRules);
  let next = createEmptyCart(profile.slug, fulfillmentType);

  for (const item of reorder.availableItems) {
    const matchedProduct = catalogById.get(item.storeProductId);
    const resolvedUnitType: UnitType =
      matchedProduct?.unitType ?? (item.selectedWeightGrams !== null ? 'LOOSE_WEIGHT' : 'PACKED');

    next = upsertCartItem(
      next,
      {
        storeProductId: item.storeProductId,
        nameEn: item.nameEn,
        nameKn: item.nameKn,
        imageUrl: matchedProduct?.imageUrl ?? null,
        unitType: resolvedUnitType,
        packSizeLabel: matchedProduct?.packSizeLabel ?? null,
        netQuantityLabel: matchedProduct?.netQuantityLabel ?? null,
        unitPricePaise: item.currentUnitPricePaise,
        mrpPaise: matchedProduct?.mrpPaise ?? item.currentUnitPricePaise,
        selectedWeightGrams: item.selectedWeightGrams,
      },
      item.quantity,
    );
  }

  return next;
}

export function StorefrontClient({ profile, initialCatalog }: StorefrontClientProps) {
  const defaultFulfillment = resolveDefaultFulfillment(profile);
  const [locale, setLocale] = useState<SupportedLocale>(() =>
    normalizeLocale(profile.defaultLanguage),
  );
  const tr = createTranslator(locale);

  const [cart, setCart] = useState<StoredCartState>(() =>
    createEmptyCart(profile.slug, defaultFulfillment),
  );
  const [cartHydrated, setCartHydrated] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [activeLooseProduct, setActiveLooseProduct] = useState<StorefrontCatalogItem | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const [items, setItems] = useState<StorefrontCatalogItem[]>(initialCatalog?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(initialCatalog?.nextCursor ?? null);
  const [hasMore, setHasMore] = useState<boolean>(initialCatalog?.hasMore ?? false);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(initialCatalog === null);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasCatalogError, setHasCatalogError] = useState<boolean>(false);

  const isFirstFilterEffectRef = useRef(true);
  const loadMoreControllerRef = useRef<AbortController | null>(null);

  // Hydrate store-scoped cart from localStorage after mount (single-store isolation by slug).
  useEffect(() => {
    setCartHydrated(false);
    const stored = readStoreCart(profile.slug, defaultFulfillment);
    const validFulfillment = clampFulfillmentType(stored.fulfillmentType, profile.deliveryRules);
    setCart({ ...stored, fulfillmentType: validFulfillment });
    setCartHydrated(true);
  }, [profile.slug, profile.deliveryRules, defaultFulfillment]);

  // Persist cart changes cleanly in an effect (keeps React state updaters pure).
  useEffect(() => {
    if (!cartHydrated || cart.storeSlug !== profile.slug) {
      return;
    }
    if (cart.items.length === 0) {
      clearStoreCart(profile.slug, cart.fulfillmentType);
    } else {
      writeStoreCart(cart);
    }
  }, [cart, cartHydrated, profile.slug]);

  // Debounce Kanglish/synonym search input.
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Abort any in-flight pagination on unmount.
  useEffect(() => {
    return () => {
      loadMoreControllerRef.current?.abort();
    };
  }, []);

  // Fetch filtered/searched catalog from API with AbortController cancellation.
  useEffect(() => {
    loadMoreControllerRef.current?.abort();
    loadMoreControllerRef.current = null;
    setIsLoadingMore(false);

    if (
      isFirstFilterEffectRef.current &&
      initialCatalog !== null &&
      debouncedQuery === '' &&
      selectedCategoryId === null &&
      retryCounter === 0
    ) {
      isFirstFilterEffectRef.current = false;
      return;
    }
    isFirstFilterEffectRef.current = false;

    const controller = new AbortController();
    setIsLoadingCatalog(true);
    setHasCatalogError(false);

    apiClient
      .getStorefrontCatalog(
        profile.slug,
        {
          q: debouncedQuery || undefined,
          categoryId: selectedCategoryId ?? undefined,
          limit: CATALOG_PAGE_LIMIT,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) {
          return;
        }
        setItems(res.items);
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      })
      .catch(() => {
        if (controller.signal.aborted) {
          return;
        }
        setHasCatalogError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingCatalog(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [profile.slug, debouncedQuery, selectedCategoryId, initialCatalog, retryCounter]);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || isLoadingMore) {
      return;
    }
    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;

    setIsLoadingMore(true);
    setHasCatalogError(false);
    try {
      const res = await apiClient.getStorefrontCatalog(
        profile.slug,
        {
          q: debouncedQuery || undefined,
          categoryId: selectedCategoryId ?? undefined,
          cursor: nextCursor,
          limit: CATALOG_PAGE_LIMIT,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) {
        return;
      }
      setItems((prev) => {
        const seen = new Set(prev.map((entry) => entry.id));
        const appended = res.items.filter((entry) => !seen.has(entry.id));
        return [...prev, ...appended];
      });
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch {
      if (!controller.signal.aborted) {
        setHasCatalogError(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingMore(false);
      }
    }
  };

  const handleFulfillmentChange = useCallback(
    (fulfillmentType: FulfillmentType) => {
      const clamped = clampFulfillmentType(fulfillmentType, profile.deliveryRules);
      setCart((prev) => setCartFulfillmentType(prev, clamped));
    },
    [profile.deliveryRules],
  );

  const handleAddUnit = useCallback((product: StorefrontCatalogItem) => {
    setCart((prev) =>
      upsertCartItem(
        prev,
        {
          storeProductId: product.id,
          nameEn: product.nameEn,
          nameKn: product.nameKn,
          imageUrl: product.imageUrl,
          unitType: product.unitType,
          packSizeLabel: product.packSizeLabel,
          netQuantityLabel: product.netQuantityLabel,
          unitPricePaise: product.pricePaise,
          mrpPaise: product.mrpPaise,
          selectedWeightGrams: null,
        },
        1,
      ),
    );
  }, []);

  const handleDecrementUnit = useCallback((product: StorefrontCatalogItem) => {
    const lineKey = buildCartLineKey(product.id, null);
    setCart((prev) => {
      const existing = prev.items.find((entry) => entry.lineKey === lineKey);
      if (!existing) {
        return prev;
      }
      return setCartItemQuantity(prev, lineKey, existing.quantity - 1);
    });
  }, []);

  const handleSelectLooseWeight = useCallback(
    (product: StorefrontCatalogItem, weightGrams: number) => {
      const unitPricePaise = calculateLooseItemPricePaise(product.pricePaise, weightGrams);
      const scaledMrpPaise =
        product.mrpPaise > 0
          ? calculateLooseItemPricePaise(product.mrpPaise, weightGrams)
          : unitPricePaise;
      setCart((prev) =>
        upsertCartItem(
          prev,
          {
            storeProductId: product.id,
            nameEn: product.nameEn,
            nameKn: product.nameKn,
            imageUrl: product.imageUrl,
            unitType: product.unitType,
            packSizeLabel: product.packSizeLabel,
            netQuantityLabel: product.netQuantityLabel,
            unitPricePaise,
            mrpPaise: scaledMrpPaise,
            selectedWeightGrams: weightGrams,
          },
          1,
        ),
      );
    },
    [],
  );

  const handleSetQuantity = useCallback((lineKey: string, quantity: number) => {
    setCart((prev) => setCartItemQuantity(prev, lineKey, quantity));
  }, []);

  const handleClearCart = useCallback(() => {
    setCart((prev) => createEmptyCart(profile.slug, prev.fulfillmentType));
  }, [profile.slug]);

  const handleApplyReorder = useCallback(
    (reorder: ReorderResponse) => {
      const nextCart = buildCartFromReorder(profile, reorder, items);
      if (!nextCart) {
        return;
      }
      setCart(nextCart);
      setIsCartOpen(true);
    },
    [profile, items],
  );

  const totals = useMemo(
    () => computeLocalCartTotals(cart.items, profile.deliveryRules, cart.fulfillmentType),
    [cart.items, profile.deliveryRules, cart.fulfillmentType],
  );

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 pb-28 pt-4 sm:pt-6">
      <StoreHeader
        profile={profile}
        locale={locale}
        onLocaleChange={setLocale}
        fulfillmentType={cart.fulfillmentType}
        onFulfillmentChange={handleFulfillmentChange}
      />

      <AdSlotContainer
        storeSlug={profile.slug}
        slotKey="STORE_HOME_TOP"
        featureFlags={profile.featureFlags}
        adSlots={profile.adSlots}
        locale={locale}
      />

      <ReorderBanner
        storeSlug={profile.slug}
        locale={locale}
        onApplyReorder={handleApplyReorder}
      />

      {/* Sticky Search + Category Pills */}
      <section
        aria-label={tr('storefront.catalog.searchLabel')}
        className="sticky top-0 z-30 -mx-4 border-y border-store-border bg-store-surface px-4 py-3 shadow-sm"
      >
        <div className="relative">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={tr('storefront.catalog.searchPlaceholder')}
            aria-label={tr('storefront.catalog.searchLabel')}
            className="min-h-[48px] w-full rounded-xl border border-store-border bg-white pl-4 pr-14 text-sm text-store-text placeholder:text-store-text-muted focus:border-store-primary focus:outline-none focus:ring-2 focus:ring-store-primary/30"
          />
          {searchInput.length > 0 ? (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label={tr('storefront.catalog.clearSearch')}
              className="absolute right-0.5 top-1/2 inline-flex min-h-[48px] min-w-[48px] -translate-y-1/2 items-center justify-center rounded-lg text-base font-bold text-store-text-muted hover:bg-store-surface hover:text-store-text"
            >
              ×
            </button>
          ) : null}
        </div>

        {profile.categories.length > 0 ? (
          <div
            className="mt-2.5 flex gap-2 overflow-x-auto pb-1"
            role="group"
            aria-label={tr('storefront.catalog.categoriesTitle')}
          >
            <button
              type="button"
              aria-pressed={selectedCategoryId === null}
              onClick={() => setSelectedCategoryId(null)}
              className={
                selectedCategoryId === null
                  ? 'inline-flex min-h-[48px] shrink-0 items-center rounded-full bg-store-primary px-4 text-xs font-semibold text-store-primary-fg'
                  : 'inline-flex min-h-[48px] shrink-0 items-center rounded-full border border-store-border bg-white px-4 text-xs font-medium text-store-text hover:bg-store-surface'
              }
            >
              {tr('storefront.catalog.allCategories')}
            </button>

            {profile.categories.map((category) => {
              const isSelected = selectedCategoryId === category.id;
              const categoryName =
                locale === 'kn' && category.nameKn ? category.nameKn : category.nameEn;

              return (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedCategoryId(category.id)}
                  className={
                    isSelected
                      ? 'inline-flex min-h-[48px] shrink-0 items-center rounded-full bg-store-primary px-4 text-xs font-semibold text-store-primary-fg'
                      : 'inline-flex min-h-[48px] shrink-0 items-center rounded-full border border-store-border bg-white px-4 text-xs font-medium text-store-text hover:bg-store-surface'
                  }
                >
                  {categoryName}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Catalog Grid */}
      <section aria-label={tr('storefront.catalog.categoriesTitle')} className="space-y-4">
        {hasCatalogError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            <span>{tr('error.network')}</span>
            <button
              type="button"
              onClick={() => setRetryCounter((count) => count + 1)}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800"
            >
              {tr('error.retry')}
            </button>
          </div>
        ) : null}

        {isLoadingCatalog ? (
          <p className="rounded-2xl border border-store-border bg-white p-6 text-center text-sm text-store-text-muted">
            {tr('storefront.catalog.searching')}
          </p>
        ) : items.length === 0 && !hasCatalogError ? (
          <div className="rounded-2xl border border-store-border bg-white p-6 text-center">
            <p className="text-base font-bold text-store-text">
              {debouncedQuery
                ? tr('storefront.catalog.noResultsTitle')
                : tr('storefront.catalog.emptyTitle')}
            </p>
            <p className="mt-1.5 text-sm text-store-text-muted">
              {debouncedQuery
                ? tr('storefront.catalog.noResultsBody')
                : tr('storefront.catalog.emptyBody')}
            </p>
          </div>
        ) : items.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                locale={locale}
                quantityInCart={getProductQuantityInCart(cart, product.id)}
                onAddUnit={handleAddUnit}
                onDecrementUnit={handleDecrementUnit}
                onOpenLooseSelector={setActiveLooseProduct}
              />
            ))}
          </div>
        ) : null}

        {hasMore ? (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadMore()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-store-border bg-white px-6 text-sm font-semibold text-store-text hover:bg-store-surface disabled:opacity-60"
            >
              {isLoadingMore
                ? tr('storefront.catalog.loadingMore')
                : tr('storefront.catalog.loadMore')}
            </button>
          </div>
        ) : null}
      </section>

      {activeLooseProduct ? (
        <LooseWeightModal
          key={activeLooseProduct.id}
          product={activeLooseProduct}
          cart={cart}
          locale={locale}
          onSelectWeight={handleSelectLooseWeight}
          onClose={() => setActiveLooseProduct(null)}
        />
      ) : null}

      <CartDrawer
        profile={profile}
        cart={cart}
        totals={totals}
        locale={locale}
        isOpen={isCartOpen}
        onOpen={() => setIsCartOpen(true)}
        onClose={() => setIsCartOpen(false)}
        onFulfillmentChange={handleFulfillmentChange}
        onSetQuantity={handleSetQuantity}
        onClearCart={handleClearCart}
      />
    </main>
  );
}
