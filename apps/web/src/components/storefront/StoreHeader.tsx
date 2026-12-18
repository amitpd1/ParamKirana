'use client';

import type { FulfillmentType } from '@paramkirana/shared';
import Link from 'next/link';
import type { StorefrontProfile } from '@/lib/api-types';
import { formatInrFromPaise } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { buildTelHref, buildWhatsAppHref, sanitizePublicImageUrl } from '@/lib/storefront-data';

export interface StoreHeaderProps {
  profile: StorefrontProfile;
  locale: SupportedLocale;
  onLocaleChange: (locale: SupportedLocale) => void;
  fulfillmentType: FulfillmentType;
  onFulfillmentChange: (fulfillmentType: FulfillmentType) => void;
}

export function StoreHeader({
  profile,
  locale,
  onLocaleChange,
  fulfillmentType,
  onFulfillmentChange,
}: StoreHeaderProps) {
  const tr = createTranslator(locale);
  const logoSrc = sanitizePublicImageUrl(profile.logoUrl);
  const telHref = buildTelHref(profile.contact.phone);
  const whatsappHref =
    profile.contact.whatsappOptIn && profile.contact.whatsappNumber
      ? buildWhatsAppHref(profile.contact.whatsappNumber)
      : null;

  const { supportsPickup, supportsDelivery, deliveryFeePaise, freeDeliveryAbovePaise, minOrderPaise } =
    profile.deliveryRules;

  const initials = profile.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <header className="rounded-2xl border border-store-border bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-store-border pb-3 text-xs">
        <nav className="flex items-center gap-3" aria-label={tr('app.title')}>
          <Link
            href="/stores"
            className="inline-flex min-h-[48px] items-center px-1 font-medium text-store-accent underline-offset-2 hover:underline"
          >
            {tr('storefront.nav.allStores')}
          </Link>
          <Link
            href="/account"
            className="inline-flex min-h-[48px] items-center px-1 font-medium text-store-accent underline-offset-2 hover:underline"
          >
            {tr('storefront.nav.myAccount')}
          </Link>
        </nav>

        <div
          role="group"
          aria-label={tr('app.language.switchLabel')}
          className="inline-flex rounded-lg border border-store-border bg-store-surface p-0.5"
        >
          <button
            type="button"
            onClick={() => onLocaleChange('en')}
            aria-pressed={locale === 'en'}
            className={
              locale === 'en'
                ? 'min-h-[48px] rounded-md bg-store-primary px-3 text-xs font-semibold text-store-primary-fg'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-store-text'
            }
          >
            {tr('app.language.en')}
          </button>
          <button
            type="button"
            onClick={() => onLocaleChange('kn')}
            aria-pressed={locale === 'kn'}
            className={
              locale === 'kn'
                ? 'min-h-[48px] rounded-md bg-store-primary px-3 text-xs font-semibold text-store-primary-fg'
                : 'min-h-[48px] rounded-md px-3 text-xs font-medium text-store-text'
            }
          >
            {tr('app.language.kn')}
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-3">
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={profile.name}
            width={56}
            height={56}
            className="h-14 w-14 shrink-0 rounded-xl border border-store-border object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-store-primary text-lg font-bold text-store-primary-fg"
          >
            {initials || 'PK'}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold leading-tight text-store-text sm:text-2xl">
              {profile.name}
            </h1>
            <span
              className={
                profile.isOpenNow
                  ? 'inline-flex min-h-[28px] items-center rounded-full bg-store-primary px-3 py-0.5 text-xs font-semibold text-store-primary-fg'
                  : 'inline-flex min-h-[28px] items-center rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-800'
              }
            >
              {profile.isOpenNow ? tr('storefront.status.open') : tr('storefront.status.closed')}
            </span>
          </div>

          {profile.tagline ? (
            <p className="mt-1 text-sm text-store-text-muted">{profile.tagline}</p>
          ) : null}

          <p className="mt-1.5 text-xs text-store-text-muted sm:text-sm">
            {profile.addressLine}
            {profile.landmark ? `, ${profile.landmark}` : ''} — {profile.city} {profile.pincode}
          </p>
        </div>
      </div>

      {!profile.isOpenNow ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
        >
          {tr('storefront.cart.storeClosedWarning')}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {profile.fssaiNumber ? (
          <span className="inline-flex min-h-[32px] items-center rounded-lg border border-store-border bg-store-surface px-2.5 py-1 text-xs font-medium text-store-text">
            {tr('storefront.badge.fssai', { number: profile.fssaiNumber })}
          </span>
        ) : null}

        {telHref ? (
          <a
            href={telHref}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-semibold text-store-text hover:bg-store-surface"
          >
            {tr('storefront.contact.call')}
          </a>
        ) : null}

        {whatsappHref ? (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-store-border bg-white px-4 text-sm font-semibold text-store-text hover:bg-store-surface"
          >
            {tr('storefront.contact.whatsapp')}
          </a>
        ) : null}
      </div>

      {supportsPickup || supportsDelivery ? (
        <div className="mt-4 rounded-xl border border-store-border bg-store-surface p-2">
          <div
            className={supportsPickup && supportsDelivery ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}
            role="group"
            aria-label={tr('storefront.fulfillment.groupLabel')}
          >
            {supportsPickup ? (
              <button
                type="button"
                aria-pressed={fulfillmentType === 'PICKUP'}
                onClick={() => onFulfillmentChange('PICKUP')}
                className={
                  fulfillmentType === 'PICKUP'
                    ? 'flex min-h-[48px] flex-col items-start justify-center rounded-lg bg-store-primary px-3 py-2 text-left text-store-primary-fg shadow-sm'
                    : 'flex min-h-[48px] flex-col items-start justify-center rounded-lg bg-white px-3 py-2 text-left text-store-text'
                }
              >
                <span className="text-sm font-semibold">{tr('storefront.fulfillment.pickup')}</span>
                <span
                  className={
                    fulfillmentType === 'PICKUP'
                      ? 'text-xs text-store-primary-fg'
                      : 'text-xs text-store-text-muted'
                  }
                >
                  {tr('storefront.fulfillment.pickupFree')}
                </span>
              </button>
            ) : null}

            {supportsDelivery ? (
              <button
                type="button"
                aria-pressed={fulfillmentType === 'DELIVERY'}
                onClick={() => onFulfillmentChange('DELIVERY')}
                className={
                  fulfillmentType === 'DELIVERY'
                    ? 'flex min-h-[48px] flex-col items-start justify-center rounded-lg bg-store-primary px-3 py-2 text-left text-store-primary-fg shadow-sm'
                    : 'flex min-h-[48px] flex-col items-start justify-center rounded-lg bg-white px-3 py-2 text-left text-store-text'
                }
              >
                <span className="text-sm font-semibold">
                  {tr('storefront.fulfillment.delivery')}
                </span>
                <span
                  className={
                    fulfillmentType === 'DELIVERY'
                      ? 'text-xs text-store-primary-fg'
                      : 'text-xs text-store-text-muted'
                  }
                >
                  {deliveryFeePaise === 0
                    ? tr('storefront.fulfillment.freeDelivery')
                    : tr('storefront.fulfillment.deliveryFee', {
                        fee: formatInrFromPaise(deliveryFeePaise),
                      })}
                </span>
              </button>
            ) : null}
          </div>

          {supportsDelivery && (minOrderPaise > 0 || freeDeliveryAbovePaise !== null) ? (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-store-text-muted">
              {minOrderPaise > 0 ? (
                <span>
                  {tr('storefront.fulfillment.minOrder', {
                    amount: formatInrFromPaise(minOrderPaise),
                  })}
                </span>
              ) : null}
              {freeDeliveryAbovePaise !== null ? (
                <span>
                  {tr('storefront.fulfillment.freeDeliveryAbove', {
                    amount: formatInrFromPaise(freeDeliveryAbovePaise),
                  })}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
