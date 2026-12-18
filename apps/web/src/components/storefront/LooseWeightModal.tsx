'use client';

import { useMemo, useRef, useState } from 'react';
import type { StorefrontCatalogItem } from '@/lib/api-types';
import {
  buildCartLineKey,
  calculateLooseItemPricePaise,
  getAllowedWeightSteps,
  type StoredCartState,
} from '@/lib/cart-storage';
import { formatInrFromPaise, formatMeasureLabel } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus-trap';

export interface LooseWeightModalProps {
  product: StorefrontCatalogItem;
  cart: StoredCartState;
  locale: SupportedLocale;
  onSelectWeight: (product: StorefrontCatalogItem, weightGrams: number) => void;
  onClose: () => void;
}

export function LooseWeightModal({
  product,
  cart,
  locale,
  onSelectWeight,
  onClose,
}: LooseWeightModalProps) {
  const tr = createTranslator(locale);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const steps = useMemo(
    () => getAllowedWeightSteps(product.unitType, product.weightStepsGrams),
    [product.unitType, product.weightStepsGrams],
  );
  const [selectedWeight, setSelectedWeight] = useState<number>(() => steps[0] ?? 500);

  useDialogFocusTrap(true, dialogRef, onClose);

  const productName = locale === 'kn' && product.nameKn ? product.nameKn : product.nameEn;
  const measureKind = product.unitType === 'LOOSE_VOLUME' ? 'VOLUME' : 'WEIGHT';
  const effectiveSelectedWeight = steps.includes(selectedWeight) ? selectedWeight : (steps[0] ?? 500);
  const selectedPricePaise = calculateLooseItemPricePaise(
    product.pricePaise,
    effectiveSelectedWeight,
  );
  const selectedWeightLabel = formatMeasureLabel(effectiveSelectedWeight, measureKind, locale);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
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
        aria-labelledby="loose-weight-modal-title"
        className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl focus:outline-none sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="loose-weight-modal-title" className="text-lg font-bold text-store-text">
              {productName}
            </h2>
            <p className="mt-0.5 text-xs text-store-text-muted">
              {product.unitType === 'LOOSE_VOLUME'
                ? tr('storefront.product.perLitreRate', {
                    price: formatInrFromPaise(product.pricePaise),
                  })
                : tr('storefront.product.perKgRate', {
                    price: formatInrFromPaise(product.pricePaise),
                  })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('storefront.looseModal.close')}
            className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-store-border text-lg font-semibold text-store-text hover:bg-store-surface"
          >
            ×
          </button>
        </div>

        <p className="mt-4 text-sm font-semibold text-store-text">
          {tr('storefront.looseModal.title')}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {steps.map((weightGrams) => {
            const optionPrice = calculateLooseItemPricePaise(product.pricePaise, weightGrams);
            const label = formatMeasureLabel(weightGrams, measureKind, locale);
            const isSelected = effectiveSelectedWeight === weightGrams;
            const lineKey = buildCartLineKey(product.id, weightGrams);
            const existingInCart =
              cart.items.find((entry) => entry.lineKey === lineKey)?.quantity ?? 0;

            return (
              <button
                key={weightGrams}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedWeight(weightGrams)}
                className={
                  isSelected
                    ? 'flex min-h-[60px] flex-col items-center justify-center rounded-xl border-2 border-store-primary bg-store-surface px-3 py-2 text-center'
                    : 'flex min-h-[60px] flex-col items-center justify-center rounded-xl border border-store-border bg-white px-3 py-2 text-center hover:bg-store-surface'
                }
              >
                <span className="text-sm font-bold text-store-text">{label}</span>
                <span className="mt-0.5 text-xs font-semibold text-store-accent">
                  {formatInrFromPaise(optionPrice)}
                </span>
                {existingInCart > 0 ? (
                  <span className="mt-0.5 text-[11px] font-medium text-store-text-muted">
                    {tr('storefront.looseModal.inCartCount', { count: existingInCart })}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectWeight(product, effectiveSelectedWeight);
            onClose();
          }}
          className="mt-5 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-store-primary px-4 text-sm font-bold text-store-primary-fg hover:bg-store-accent"
        >
          {tr('storefront.looseModal.addToCart', {
            weight: selectedWeightLabel,
            price: formatInrFromPaise(selectedPricePaise),
          })}
        </button>
      </div>
    </div>
  );
}
