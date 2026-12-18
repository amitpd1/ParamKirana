import type { Metadata, Viewport } from 'next';
import { cache } from 'react';
import { apiClient, isApiError } from './api-client';
import type { StorefrontCatalogResponse, StorefrontProfile } from './api-types';
import { normalizeLocale, t } from './i18n';
import { resolveThemePalette } from './theme';

const SAFE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DEFAULT_OPENGRAPH_IMAGE = '/icons/icon-512.png';

export function sanitizePublicImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeStoreSlugParam(rawSlug: string): string | null {
  const cleaned = rawSlug.trim().toLowerCase();
  if (!SAFE_SLUG_PATTERN.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Per-request memoized storefront profile fetcher shared between `generateMetadata`,
 * `generateViewport`, layout, and page components.
 */
export const getCachedStorefrontProfile = cache(
  async (rawSlug: string): Promise<StorefrontProfile | null> => {
    const slug = normalizeStoreSlugParam(rawSlug);
    if (!slug) {
      return null;
    }

    try {
      return await apiClient.getStorefrontProfile(slug, {
        next: { revalidate: 60 },
      });
    } catch (error) {
      if (isApiError(error) && error.status === 404) {
        return null;
      }
      throw error;
    }
  },
);

export const getCachedStorefrontCatalog = cache(
  async (rawSlug: string): Promise<StorefrontCatalogResponse | null> => {
    const slug = normalizeStoreSlugParam(rawSlug);
    if (!slug) {
      return null;
    }

    try {
      return await apiClient.getStorefrontCatalog(
        slug,
        { limit: 24 },
        { next: { revalidate: 30 } },
      );
    } catch {
      return null;
    }
  },
);

export function buildTelHref(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) {
    return null;
  }
  const trimmed = rawPhone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return `tel:${hasLeadingPlus ? '+' : ''}${digits}`;
}

export function buildWhatsAppHref(
  rawPhone: string | null | undefined,
  prefillMessage?: string,
): string | null {
  if (!rawPhone) {
    return null;
  }
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) {
    return null;
  }
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const query = prefillMessage ? `?text=${encodeURIComponent(prefillMessage)}` : '';
  return `https://wa.me/${normalized}${query}`;
}

export function buildStorefrontMetadata(store: StorefrontProfile | null): Metadata {
  if (!store) {
    return {
      title: `${t('en', 'storefront.notFound.title')} | ${t('en', 'app.title')}`,
      description: t('en', 'storefront.notFound.description'),
      robots: { index: false, follow: false },
    };
  }

  const locale = normalizeLocale(store.defaultLanguage);
  const description =
    store.tagline && store.tagline.trim().length > 0
      ? store.tagline.trim()
      : t(locale, 'storefront.meta.description', {
          storeName: store.name,
          city: store.city,
        });

  const previewImageUrl =
    sanitizePublicImageUrl(store.bannerUrl) ??
    sanitizePublicImageUrl(store.logoUrl) ??
    DEFAULT_OPENGRAPH_IMAGE;
  const openGraphImages = [
    {
      url: previewImageUrl,
      alt: store.name,
    },
  ];

  return {
    title: {
      default: store.name,
      template: `%s | ${store.name}`,
    },
    description,
    manifest: `/${store.slug}/manifest.webmanifest`,
    openGraph: {
      type: 'website',
      url: `/${store.slug}`,
      siteName: store.name,
      title: store.name,
      description,
      locale: locale === 'kn' ? 'kn_IN' : 'en_IN',
      images: openGraphImages,
    },
    twitter: {
      card: 'summary_large_image',
      title: store.name,
      description,
      images: [previewImageUrl],
    },
    appleWebApp: {
      capable: true,
      title: store.name,
      statusBarStyle: 'default',
    },
  };
}

export function buildStorefrontViewport(store: StorefrontProfile | null): Viewport {
  const palette = resolveThemePalette(store?.themePaletteKey);
  return {
    themeColor: palette.primaryHex,
    width: 'device-width',
    initialScale: 1,
  };
}
