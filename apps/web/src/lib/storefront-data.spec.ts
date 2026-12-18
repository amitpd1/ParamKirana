import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from './api-client';
import type { StorefrontProfile } from './api-types';
import {
  buildStorefrontMetadata,
  buildStorefrontViewport,
  getCachedStorefrontProfile,
  normalizeStoreSlugParam,
  sanitizePublicImageUrl,
} from './storefront-data';
import { resolveThemePalette } from './theme';

function makeStoreProfile(overrides: Partial<StorefrontProfile> = {}): StorefrontProfile {
  return {
    id: 'store-1',
    slug: 'ravi-stores',
    vertical: 'GROCERY',
    name: 'Ravi Kirana Stores',
    tagline: 'Fresh groceries delivered in 30 mins',
    logoUrl: 'https://cdn.paramkirana.in/ravi-logo.webp',
    bannerUrl: 'https://cdn.paramkirana.in/ravi-banner.webp',
    themePaletteKey: 'saffron',
    theme: resolveThemePalette('saffron'),
    addressLine: '12 Main Road, Jayanagar',
    landmark: 'Near Bus Stop',
    city: 'Bengaluru',
    pincode: '560041',
    lat: 12.925,
    lng: 77.593,
    fssaiNumber: '11223344556677',
    isOpenNow: true,
    hours: null,
    deliveryRules: {
      supportsPickup: true,
      supportsDelivery: true,
      deliveryPincodes: ['560041'],
      minOrderPaise: 20_000,
      deliveryFeePaise: 2_000,
      freeDeliveryAbovePaise: 50_000,
    },
    upi: {
      upiId: 'ravistores@upi',
      upiPayeeName: 'Ravi Kirana Stores',
    },
    contact: {
      phone: '+919876543210',
      whatsappOptIn: true,
      whatsappNumber: '+919876543210',
    },
    defaultLanguage: 'en',
    featureFlags: { ads_enabled: false, ai_assistant_enabled: false },
    adSlots: [],
    categories: [],
    ...overrides,
  };
}

describe('storefront metadata & slug normalization', () => {
  it('validates and normalizes store slugs', () => {
    expect(normalizeStoreSlugParam('Ravi-Stores')).toBe('ravi-stores');
    expect(normalizeStoreSlugParam('  kaveri-mart-1  ')).toBe('kaveri-mart-1');
    expect(normalizeStoreSlugParam('../admin')).toBeNull();
    expect(normalizeStoreSlugParam('')).toBeNull();
    expect(normalizeStoreSlugParam('bad slug!')).toBeNull();
  });

  it('builds OpenGraph metadata and per-store manifest link for WhatsApp previews', () => {
    const profile = makeStoreProfile();
    const metadata = buildStorefrontMetadata(profile);

    expect(metadata.manifest).toBe('/ravi-stores/manifest.webmanifest');
    expect(metadata.description).toBe('Fresh groceries delivered in 30 mins');
    expect(metadata.openGraph?.url).toBe('/ravi-stores');
    expect(metadata.openGraph?.title).toBe('Ravi Kirana Stores');
    expect(metadata.openGraph?.description).toBe('Fresh groceries delivered in 30 mins');
    expect(metadata.openGraph?.images).toEqual([
      { url: 'https://cdn.paramkirana.in/ravi-banner.webp', alt: 'Ravi Kirana Stores' },
    ]);
  });

  it('rejects unsafe image schemes and falls back from empty bannerUrl to logoUrl or default icon', () => {
    expect(sanitizePublicImageUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizePublicImageUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(sanitizePublicImageUrl('//evil.example/a.png')).toBeNull();
    expect(sanitizePublicImageUrl('/icons/icon-512.png')).toBe('/icons/icon-512.png');

    const withUnsafeBanner = buildStorefrontMetadata(
      makeStoreProfile({ bannerUrl: 'javascript:alert(1)', logoUrl: 'https://cdn.paramkirana.in/logo.png' }),
    );
    expect(withUnsafeBanner.openGraph?.images).toEqual([
      { url: 'https://cdn.paramkirana.in/logo.png', alt: 'Ravi Kirana Stores' },
    ]);

    const withEmptyImages = buildStorefrontMetadata(
      makeStoreProfile({ bannerUrl: '   ', logoUrl: '' }),
    );
    expect(withEmptyImages.openGraph?.images).toEqual([
      { url: '/icons/icon-512.png', alt: 'Ravi Kirana Stores' },
    ]);
  });

  it('returns null on 404 and rethrows 5xx errors in getCachedStorefrontProfile', async () => {
    const spy = vi
      .spyOn(apiClient, 'getStorefrontProfile')
      .mockRejectedValueOnce(new ApiError(404, 'STORE_NOT_FOUND', 'Not found'))
      .mockRejectedValueOnce(new ApiError(503, 'UPSTREAM_DOWN', 'Unavailable'));

    try {
      await expect(getCachedStorefrontProfile('missing-store')).resolves.toBeNull();
      await expect(getCachedStorefrontProfile('failing-store')).rejects.toMatchObject({
        status: 503,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('falls back to logoUrl and localized description when banner and tagline are absent', () => {
    const profile = makeStoreProfile({
      tagline: null,
      bannerUrl: null,
      defaultLanguage: 'kn',
    });
    const metadata = buildStorefrontMetadata(profile);

    expect(metadata.description).toContain('Ravi Kirana Stores');
    expect(metadata.description).toContain('Bengaluru');
    expect(metadata.openGraph?.images).toEqual([
      { url: 'https://cdn.paramkirana.in/ravi-logo.webp', alt: 'Ravi Kirana Stores' },
    ]);
  });

  it('returns safe not-found metadata and default viewport when store is null', () => {
    const metadata = buildStorefrontMetadata(null);
    expect(metadata.title).toContain('Store not found');
    expect(metadata.robots).toEqual({ index: false, follow: false });

    const viewport = buildStorefrontViewport(null);
    expect(viewport.themeColor).toBe('#047857');
  });

  it('sets viewport themeColor from store themePaletteKey', () => {
    const viewport = buildStorefrontViewport(makeStoreProfile({ themePaletteKey: 'indigo' }));
    expect(viewport.themeColor).toBe('#3730A3');
  });
});
