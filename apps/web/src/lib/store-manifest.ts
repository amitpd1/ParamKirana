import { NextResponse } from 'next/server';
import { apiClient, isApiError } from './api-client';
import type { StorefrontManifest } from './api-types';
import { normalizeLocale, t } from './i18n';
import { normalizeStoreSlugParam, sanitizePublicImageUrl } from './storefront-data';
import { resolveThemePalette } from './theme';

const MANIFEST_CONTENT_TYPE = 'application/manifest+json; charset=utf-8';
const MANIFEST_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';
const ICON_SIZES_PATTERN = /^(\d+x\d+|any)(\s+(\d+x\d+|any))*$/;
const SAFE_IMAGE_MIME_PATTERN = /^image\/[a-z0-9.+-]+$/i;

const DEFAULT_FALLBACK_ICONS: StorefrontManifest['icons'] = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
];

export interface ManifestRouteDeps {
  fetchManifest: (slug: string) => Promise<StorefrontManifest>;
}

function isSafeHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function sanitizeManifestIcons(rawIcons: unknown): StorefrontManifest['icons'] {
  if (!Array.isArray(rawIcons)) {
    return DEFAULT_FALLBACK_ICONS;
  }
  const sanitized: StorefrontManifest['icons'] = [];
  for (const entry of rawIcons) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const candidate = entry as { src?: unknown; sizes?: unknown; type?: unknown };
    const safeSrc = sanitizePublicImageUrl(candidate.src);
    if (!safeSrc) {
      continue;
    }
    const sizes =
      typeof candidate.sizes === 'string' && ICON_SIZES_PATTERN.test(candidate.sizes.trim())
        ? candidate.sizes.trim()
        : '512x512';
    const type =
      typeof candidate.type === 'string' && SAFE_IMAGE_MIME_PATTERN.test(candidate.type.trim())
        ? candidate.type.trim()
        : 'image/png';
    sanitized.push({ src: safeSrc, sizes, type });
  }
  return sanitized.length > 0 ? sanitized : DEFAULT_FALLBACK_ICONS;
}

function sanitizeManifest(slug: string, raw: StorefrontManifest): StorefrontManifest {
  const fallbackPalette = resolveThemePalette();
  const locale = normalizeLocale(raw.lang);
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName || t(locale, 'app.title');
  const rawShortName = typeof raw.short_name === 'string' ? raw.short_name.trim() : '';
  const shortName = rawShortName || name.slice(0, 12).trim();
  const rawDescription = typeof raw.description === 'string' ? raw.description.trim() : '';
  const description =
    rawDescription || t(locale, 'storefront.meta.manifestDescription', { storeName: name });

  const icons = sanitizeManifestIcons(raw.icons);

  return {
    name,
    short_name: shortName,
    description,
    start_url: `/${slug}`,
    scope: `/${slug}`,
    display: 'standalone',
    background_color: isSafeHexColor(raw.background_color)
      ? raw.background_color
      : fallbackPalette.surfaceHex,
    theme_color: isSafeHexColor(raw.theme_color) ? raw.theme_color : fallbackPalette.primaryHex,
    lang: locale,
    icons,
  };
}

export async function handleStoreManifestGet(
  rawSlug: string,
  deps: ManifestRouteDeps = {
    fetchManifest: (slug) =>
      apiClient.getStorefrontManifest(slug, {
        next: { revalidate: 300 },
      }),
  },
): Promise<NextResponse> {
  const slug = normalizeStoreSlugParam(rawSlug);
  if (!slug) {
    return NextResponse.json(
      { code: 'STORE_NOT_FOUND', message: t('en', 'storefront.notFound.title') },
      { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } },
    );
  }

  try {
    const manifest = await deps.fetchManifest(slug);
    const sanitized = sanitizeManifest(slug, manifest);

    return new NextResponse(JSON.stringify(sanitized), {
      status: 200,
      headers: {
        'Content-Type': MANIFEST_CONTENT_TYPE,
        'Cache-Control': MANIFEST_CACHE_CONTROL,
      },
    });
  } catch (error) {
    if (isApiError(error) && error.status === 404) {
      return NextResponse.json(
        { code: 'STORE_NOT_FOUND', message: t('en', 'storefront.notFound.title') },
        { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } },
      );
    }

    return NextResponse.json(
      { code: 'MANIFEST_UNAVAILABLE', message: t('en', 'error.network') },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
