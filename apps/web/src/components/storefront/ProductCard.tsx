'use client';

import type { StorefrontCatalogItem } from '@/lib/api-types';
import { isLooseUnitType } from '@/lib/cart-storage';
import { formatInrFromPaise } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { sanitizePublicImageUrl } from '@/lib/storefront-data';

export interface ProductCardProps {
  product: StorefrontCatalogItem;
  locale: SupportedLocale;
  quantityInCart: number;
  onAddUnit: (product: StorefrontCatalogItem) => void;
  onDecrementUnit: (product: StorefrontCatalogItem) => void;
  onOpenLooseSelector: (product: StorefrontCatalogItem) => void;
}

export function ProductCard({
  product,
  locale,
  quantityInCart,
  onAddUnit,
  onDecrementUnit,
  onOpenLooseSelector,
}: ProductCardProps) {
  const tr = createTranslator(locale);
  const displayName = locale === 'kn' && product.nameKn ? product.nameKn : product.nameEn;
  const secondaryName = locale === 'kn' && product.nameKn ? product.nameEn : product.nameKn;
  const imageSrc = sanitizePublicImageUrl(product.imageUrl);
  const isLoose = isLooseUnitType(product.unitType);
  const legalQuantity = product.netQuantityLabel ?? product.packSizeLabel ?? product.variantLabel;
  const hasMrpDiscount = product.mrpPaise > product.pricePaise;

  const formattedPrice = isLoose
    ? product.unitType === 'LOOSE_VOLUME'
      ? tr('storefront.product.perLitreRate', { price: formatInrFromPaise(product.pricePaise) })
      : tr('storefront.product.perKgRate', { price: formatInrFromPaise(product.pricePaise) })
    : formatInrFromPaise(product.pricePaise);

  const formattedMrp = isLoose
    ? product.unitType === 'LOOSE_VOLUME'
      ? tr('storefront.product.perLitreRate', { price: formatInrFromPaise(product.mrpPaise) })
      : tr('storefront.product.perKgRate', { price: formatInrFromPaise(product.mrpPaise) })
    : formatInrFromPaise(product.mrpPaise);

  return (
    <article
      data-testid={`product-card-${product.id}`}
      className="flex flex-col justify-between rounded-2xl border border-store-border bg-white p-3.5 shadow-sm"
    >
      <div>
        <div className="flex gap-3">
          {imageSrc ? (
            <img
              src={imageSrc}
              alt={displayName}
              width={72}
              height={72}
              loading="lazy"
              className="h-[72px] w-[72px] shrink-0 rounded-xl border border-store-border/60 bg-store-surface object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-xl border border-store-border/60 bg-store-surface text-base font-bold text-store-accent"
            >
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="min-w-0 flex-1">
            {product.brand ? (
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-store-text-muted">
                {product.brand}
              </p>
            ) : null}
            <h3 className="line-clamp-2 text-sm font-bold leading-snug text-store-text">
              {displayName}
            </h3>
            {secondaryName && secondaryName !== displayName ? (
              <p className="mt-0.5 truncate text-xs text-store-text-muted">{secondaryName}</p>
            ) : null}

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-store-text-muted">
              {legalQuantity ? <span className="font-medium text-store-text">{legalQuantity}</span> : null}
              {product.countryOfOrigin ? (
                <span>{tr('storefront.product.origin', { country: product.countryOfOrigin })}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-2 border-t border-store-border/50 pt-3">
        <div>
          <p className="text-base font-bold text-store-text">{formattedPrice}</p>
          {hasMrpDiscount ? (
            <p className="text-xs text-store-text-muted">
              <del className="line-through">
                {tr('storefront.product.mrpLabel', { price: formattedMrp })}
              </del>
            </p>
          ) : null}
        </div>

        {!product.inStock ? (
          <span className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-600">
            {tr('storefront.product.outOfStock')}
          </span>
        ) : isLoose ? (
          <button
            type="button"
            onClick={() => onOpenLooseSelector(product)}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-store-primary px-4 text-sm font-semibold text-store-primary-fg hover:bg-store-accent"
          >
            {quantityInCart > 0
              ? tr('storefront.product.chooseWeightWithCount', { count: quantityInCart })
              : tr('storefront.product.chooseWeight')}
          </button>
        ) : quantityInCart > 0 ? (
          <div className="inline-flex items-center overflow-hidden rounded-xl border border-store-primary bg-store-surface">
            <button
              type="button"
              onClick={() => onDecrementUnit(product)}
              aria-label={tr('storefront.product.decreaseQty', { name: displayName })}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center text-lg font-bold text-store-primary hover:bg-store-primary hover:text-store-primary-fg"
            >
              −
            </button>
            <span className="min-w-[28px] text-center text-sm font-bold text-store-text">
              {quantityInCart}
            </span>
            <button
              type="button"
              onClick={() => onAddUnit(product)}
              aria-label={tr('storefront.product.increaseQty', { name: displayName })}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center text-lg font-bold text-store-primary hover:bg-store-primary hover:text-store-primary-fg"
            >
              +
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onAddUnit(product)}
            className="inline-flex min-h-[48px] min-w-[88px] items-center justify-center rounded-xl bg-store-primary px-4 text-sm font-semibold text-store-primary-fg hover:bg-store-accent"
          >
            + {tr('storefront.product.add')}
          </button>
        )}
      </div>
    </article>
  );
}
