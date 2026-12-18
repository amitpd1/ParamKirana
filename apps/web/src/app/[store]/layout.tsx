import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { createTranslator, normalizeLocale } from '@/lib/i18n';
import {
  buildStorefrontMetadata,
  buildStorefrontViewport,
  getCachedStorefrontProfile,
} from '@/lib/storefront-data';
import { buildStoreThemeStyle, resolveThemePalette } from '@/lib/theme';

interface StoreLayoutProps {
  children: React.ReactNode;
  params: Promise<{ store: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Metadata> {
  const { store: slug } = await params;
  const profile = await getCachedStorefrontProfile(slug);
  return buildStorefrontMetadata(profile);
}

export async function generateViewport({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Viewport> {
  const { store: slug } = await params;
  const profile = await getCachedStorefrontProfile(slug);
  return buildStorefrontViewport(profile);
}

export default async function StorefrontLayout({ children, params }: StoreLayoutProps) {
  const { store: slug } = await params;
  const profile = await getCachedStorefrontProfile(slug);

  if (!profile) {
    notFound();
  }

  const locale = normalizeLocale(profile.defaultLanguage);
  const tr = createTranslator(locale);
  const palette = resolveThemePalette(profile.themePaletteKey);
  const themeStyle = buildStoreThemeStyle(profile.themePaletteKey);

  return (
    <div
      lang={locale}
      data-store-slug={profile.slug}
      data-theme-palette={palette.key}
      style={themeStyle}
      className="min-h-screen flex flex-col bg-store-surface text-store-text"
    >
      <a
        href="#store-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-store-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-store-primary-fg focus:shadow-lg"
      >
        {tr('app.skipToContent')}
      </a>

      <div id="store-main-content" className="flex-1">
        {children}
      </div>

      <footer className="border-t border-store-border bg-white/90 px-4 py-4 text-center text-xs text-store-text-muted">
        <p className="font-medium text-store-text">{tr('payment.trustNotice')}</p>
        <p className="mt-1">{tr('app.poweredBy')}</p>
      </footer>
    </div>
  );
}
