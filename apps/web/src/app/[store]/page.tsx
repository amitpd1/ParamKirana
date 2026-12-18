import { notFound } from 'next/navigation';
import { formatInrFromPaise } from '@/lib/formatters';
import { createTranslator, normalizeLocale } from '@/lib/i18n';
import { getCachedStorefrontProfile } from '@/lib/storefront-data';

interface StoreHomePageProps {
  params: Promise<{ store: string }>;
}

export default async function StoreHomePage({ params }: StoreHomePageProps) {
  const { store: slug } = await params;
  const profile = await getCachedStorefrontProfile(slug);

  if (!profile) {
    notFound();
  }

  const locale = normalizeLocale(profile.defaultLanguage);
  const tr = createTranslator(locale);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <header className="rounded-2xl border border-store-border bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-store-text">{profile.name}</h1>
            {profile.tagline ? (
              <p className="mt-1 text-sm text-store-text-muted">{profile.tagline}</p>
            ) : null}
          </div>
          <span
            className={
              profile.isOpenNow
                ? 'inline-flex min-h-[32px] items-center rounded-full bg-store-primary px-3 py-1 text-xs font-semibold text-store-primary-fg'
                : 'inline-flex min-h-[32px] items-center rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800'
            }
          >
            {profile.isOpenNow ? tr('storefront.status.open') : tr('storefront.status.closed')}
          </span>
        </div>

        <p className="mt-3 text-sm text-store-text-muted">
          {profile.addressLine}
          {profile.landmark ? `, ${profile.landmark}` : ''} — {profile.city} {profile.pincode}
        </p>

        <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium">
          {profile.fssaiNumber ? (
            <span className="rounded-md border border-store-border bg-store-surface px-2.5 py-1 text-store-text">
              {tr('storefront.badge.fssai', { number: profile.fssaiNumber })}
            </span>
          ) : null}

          {profile.deliveryRules.supportsPickup ? (
            <span className="rounded-md border border-store-border bg-store-surface px-2.5 py-1 text-store-text">
              {tr('storefront.fulfillment.pickupFree')}
            </span>
          ) : null}

          {profile.deliveryRules.supportsDelivery ? (
            <span className="rounded-md border border-store-border bg-store-surface px-2.5 py-1 text-store-text">
              {profile.deliveryRules.deliveryFeePaise === 0
                ? tr('storefront.fulfillment.freeDelivery')
                : tr('storefront.fulfillment.deliveryFee', {
                    fee: formatInrFromPaise(profile.deliveryRules.deliveryFeePaise),
                  })}
            </span>
          ) : null}

          {profile.deliveryRules.minOrderPaise > 0 ? (
            <span className="rounded-md border border-store-border bg-store-surface px-2.5 py-1 text-store-text">
              {tr('storefront.fulfillment.minOrder', {
                amount: formatInrFromPaise(profile.deliveryRules.minOrderPaise),
              })}
            </span>
          ) : null}
        </div>
      </header>

      {profile.categories.length > 0 ? (
        <section className="mt-6" aria-label={tr('storefront.catalog.categoriesTitle')}>
          <h2 className="text-lg font-semibold text-store-text">
            {tr('storefront.catalog.categoriesTitle')}
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {profile.categories.map((category) => (
              <li
                key={category.id}
                className="rounded-xl border border-store-border bg-white p-3 shadow-sm"
              >
                <p className="text-sm font-semibold text-store-text">
                  {locale === 'kn' && category.nameKn ? category.nameKn : category.nameEn}
                </p>
                <p className="mt-1 text-xs text-store-text-muted">
                  {tr('storefront.catalog.itemCount', { count: category.itemCount })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="mt-6 rounded-xl border border-store-border bg-white p-4 text-sm text-store-text-muted">
          {tr('storefront.catalog.comingSoon')}
        </p>
      )}
    </main>
  );
}
