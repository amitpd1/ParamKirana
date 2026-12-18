'use client';

import type { FulfillmentType } from '@paramkirana/shared';
import Link from 'next/link';
import { useRef } from 'react';
import type { CartTotalsSummary, StorefrontProfile } from '@/lib/api-types';
import { getCartItemCount, type StoredCartState } from '@/lib/cart-storage';
import { formatInrFromPaise, formatMeasureLabel } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus-trap';

export interface CartDrawerProps {
  profile: StorefrontProfile;
  cart: StoredCartState;
  totals: CartTotalsSummary;
  locale: SupportedLocale;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onFulfillmentChange: (fulfillmentType: FulfillmentType) => void;
  onSetQuantity: (lineKey: string, quantity: number) => void;
  onClearCart: () => void;
}

export function CartDrawer({
  profile,
  cart,
  totals,
  locale,
  isOpen,
  onOpen,
  onClose,
  onFulfillmentChange,
  onSetQuantity,
  onClearCart,
}: CartDrawerProps) {
  const tr = createTranslator(locale);
  const itemCount = getCartItemCount(cart);
  const itemCountLabel =
    itemCount === 1
      ? tr('storefront.cart.itemCountSingle')
      : tr('storefront.cart.itemCountPlural', { count: itemCount });

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(isOpen, dialogRef, onClose);

  if (itemCount === 0 && !isOpen) {
    return null;
  }

  const checkoutHref = `/${profile.slug}/checkout`;

  return (
    <>
      {itemCount > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-store-border bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpen}
              className="flex min-h-[48px] flex-1 flex-col items-start justify-center rounded-xl px-2 text-left hover:bg-store-surface"
            >
              <span className="text-xs font-medium text-store-text-muted">{itemCountLabel}</span>
              <span className="text-base font-bold text-store-text">
                {formatInrFromPaise(totals.totalPaise)}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpen}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-store-border bg-store-surface px-4 text-sm font-semibold text-store-text hover:bg-white"
              >
                {tr('storefront.cart.viewCart')}
              </button>
              <Link
                href={checkoutHref}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-store-primary px-5 text-sm font-bold text-store-primary-fg hover:bg-store-accent"
              >
                {tr('storefront.cart.proceedCheckout')}
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-drawer-title"
            className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl focus:outline-none sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-store-border px-5 py-4">
              <div>
                <h2 id="cart-drawer-title" className="text-lg font-bold text-store-text">
                  {tr('storefront.cart.title')}
                </h2>
                <p className="text-xs text-store-text-muted">{profile.name}</p>
              </div>
              <div className="flex items-center gap-2">
                {cart.items.length > 0 ? (
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="inline-flex min-h-[48px] items-center rounded-lg px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    {tr('storefront.cart.clearCart')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={tr('storefront.cart.closeDrawer')}
                  className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-store-border text-lg font-bold text-store-text hover:bg-store-surface"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {!profile.isOpenNow ? (
                <p
                  role="status"
                  className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                >
                  {tr('storefront.cart.storeClosedWarning')}
                </p>
              ) : null}

              {profile.deliveryRules.supportsPickup && profile.deliveryRules.supportsDelivery ? (
                <div
                  role="group"
                  aria-label={tr('storefront.fulfillment.groupLabel')}
                  className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-store-border bg-store-surface p-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={cart.fulfillmentType === 'PICKUP'}
                    onClick={() => onFulfillmentChange('PICKUP')}
                    className={
                      cart.fulfillmentType === 'PICKUP'
                        ? 'min-h-[48px] rounded-lg bg-store-primary px-3 text-xs font-bold text-store-primary-fg'
                        : 'min-h-[48px] rounded-lg bg-white px-3 text-xs font-semibold text-store-text'
                    }
                  >
                    {tr('storefront.fulfillment.pickup')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={cart.fulfillmentType === 'DELIVERY'}
                    onClick={() => onFulfillmentChange('DELIVERY')}
                    className={
                      cart.fulfillmentType === 'DELIVERY'
                        ? 'min-h-[48px] rounded-lg bg-store-primary px-3 text-xs font-bold text-store-primary-fg'
                        : 'min-h-[48px] rounded-lg bg-white px-3 text-xs font-semibold text-store-text'
                    }
                  >
                    {tr('storefront.fulfillment.delivery')}
                  </button>
                </div>
              ) : null}

              {cart.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-store-text-muted">
                  {tr('storefront.cart.empty')}
                </p>
              ) : (
                <ul className="divide-y divide-store-border/60">
                  {cart.items.map((item) => {
                    const itemName = locale === 'kn' && item.nameKn ? item.nameKn : item.nameEn;
                    const variantText =
                      item.selectedWeightGrams !== null
                        ? formatMeasureLabel(
                            item.selectedWeightGrams,
                            item.unitType === 'LOOSE_VOLUME' ? 'VOLUME' : 'WEIGHT',
                            locale,
                          )
                        : (item.netQuantityLabel ?? item.packSizeLabel ?? null);

                    return (
                      <li key={item.lineKey} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-store-text">{itemName}</p>
                          {variantText ? (
                            <p className="text-xs text-store-text-muted">{variantText}</p>
                          ) : null}
                          <p className="mt-0.5 text-xs font-semibold text-store-accent">
                            {formatInrFromPaise(item.unitPricePaise * item.quantity)}
                          </p>
                        </div>

                        <div className="inline-flex items-center overflow-hidden rounded-xl border border-store-border bg-store-surface">
                          <button
                            type="button"
                            onClick={() => onSetQuantity(item.lineKey, item.quantity - 1)}
                            aria-label={
                              item.quantity === 1
                                ? tr('storefront.cart.removeItem', { name: itemName })
                                : tr('storefront.product.decreaseQty', { name: itemName })
                            }
                            className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center text-base font-bold text-store-primary hover:bg-store-primary hover:text-store-primary-fg"
                          >
                            −
                          </button>
                          <span className="min-w-[28px] text-center text-sm font-bold text-store-text">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSetQuantity(item.lineKey, item.quantity + 1)}
                            aria-label={tr('storefront.product.increaseQty', { name: itemName })}
                            className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center text-base font-bold text-store-primary hover:bg-store-primary hover:text-store-primary-fg"
                          >
                            +
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {cart.items.length > 0 ? (
                <div className="mt-4 space-y-2 rounded-xl border border-store-border bg-store-surface p-3.5 text-sm">
                  <div className="flex justify-between text-store-text-muted">
                    <span>{tr('storefront.cart.subtotal')}</span>
                    <span className="font-medium text-store-text">
                      {formatInrFromPaise(totals.subtotalPaise)}
                    </span>
                  </div>

                  <div className="flex justify-between text-store-text-muted">
                    <span>{tr('storefront.cart.deliveryFee')}</span>
                    <span className="font-medium text-store-text">
                      {totals.deliveryFeePaise === 0
                        ? tr('storefront.cart.deliveryFree')
                        : formatInrFromPaise(totals.deliveryFeePaise)}
                    </span>
                  </div>

                  <div className="flex justify-between border-t border-store-border pt-2 text-base font-bold text-store-text">
                    <span>{tr('storefront.cart.total')}</span>
                    <span>{formatInrFromPaise(totals.totalPaise)}</span>
                  </div>

                  {cart.fulfillmentType === 'DELIVERY' && totals.shortfallForMinOrderPaise > 0 ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                      {tr('storefront.cart.minOrderShortfall', {
                        amount: formatInrFromPaise(totals.shortfallForMinOrderPaise),
                        minOrder: formatInrFromPaise(totals.minOrderPaise),
                      })}
                    </p>
                  ) : null}

                  {cart.fulfillmentType === 'DELIVERY' &&
                  totals.freeDeliveryAbovePaise !== null &&
                  totals.amountForFreeDeliveryPaise > 0 ? (
                    <p className="text-xs font-medium text-store-accent">
                      {tr('storefront.cart.freeDeliveryProgress', {
                        amount: formatInrFromPaise(totals.amountForFreeDeliveryPaise),
                      })}
                    </p>
                  ) : null}

                  {cart.fulfillmentType === 'DELIVERY' &&
                  totals.freeDeliveryAbovePaise !== null &&
                  totals.amountForFreeDeliveryPaise === 0 ? (
                    <p className="text-xs font-semibold text-store-accent">
                      {tr('storefront.cart.freeDeliveryUnlocked')}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <p className="mt-3 text-center text-xs text-store-text-muted">
                {tr('payment.trustNotice')}
              </p>
            </div>

            {cart.items.length > 0 ? (
              <div className="border-t border-store-border p-4">
                <Link
                  href={checkoutHref}
                  onClick={onClose}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-store-primary px-5 text-sm font-bold text-store-primary-fg hover:bg-store-accent"
                >
                  {tr('storefront.cart.proceedCheckout')} · {formatInrFromPaise(totals.totalPaise)}
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
