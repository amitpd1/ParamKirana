import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import type { StorefrontManifest } from '@/lib/api-types';
import { handleStoreManifestGet } from '@/lib/store-manifest';
import { GET } from './route';

function makeManifest(overrides: Partial<StorefrontManifest> = {}): StorefrontManifest {
  return {
    name: 'Ravi Kirana Stores',
    short_name: 'Ravi Kirana',
    description: 'Fresh groceries delivered fast',
    start_url: '/ravi-stores',
    scope: '/ravi-stores',
    display: 'standalone',
    background_color: '#FFFBEB',
    theme_color: '#B45309',
    lang: 'en',
    icons: [
      { src: 'https://cdn.paramkirana.in/ravi.webp', sizes: '512x512', type: 'image/webp' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    ...overrides,
  };
}

describe('GET /[store]/manifest.webmanifest', () => {
  it('returns per-store PWA manifest with proper content-type and cache headers', async () => {
    const fetchManifest = vi.fn().mockResolvedValue(makeManifest());

    const response = await handleStoreManifestGet('Ravi-Stores', { fetchManifest });

    expect(fetchManifest).toHaveBeenCalledWith('ravi-stores');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/manifest+json; charset=utf-8');
    expect(response.headers.get('cache-control')).toContain('max-age=300');

    const body = (await response.json()) as StorefrontManifest;
    expect(body.name).toBe('Ravi Kirana Stores');
    expect(body.short_name).toBe('Ravi Kirana');
    expect(body.start_url).toBe('/ravi-stores');
    expect(body.scope).toBe('/ravi-stores');
    expect(body.display).toBe('standalone');
    expect(body.theme_color).toBe('#B45309');
    expect(body.background_color).toBe('#FFFBEB');
    expect(body.icons.length).toBe(2);
  });

  it('sanitizes unsafe theme colors and unsafe icons, falling back to default icons', async () => {
    const fetchManifest = vi.fn().mockResolvedValue(
      makeManifest({
        theme_color: 'javascript:alert(1)',
        background_color: 'not-a-hex',
        icons: [
          { src: 'javascript:alert(1)', sizes: '192x192', type: 'image/png' },
          { src: '//evil.example/icon.png', sizes: '512x512', type: 'image/png' },
        ],
        start_url: 'https://evil.example',
        scope: '/',
      }),
    );

    const response = await handleStoreManifestGet('ravi-stores', { fetchManifest });
    expect(response.status).toBe(200);

    const body = (await response.json()) as StorefrontManifest;
    expect(body.theme_color).toBe('#047857');
    expect(body.background_color).toBe('#ECFDF5');
    expect(body.start_url).toBe('/ravi-stores');
    expect(body.scope).toBe('/ravi-stores');
    expect(body.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ]);
  });

  it('returns 404 when slug is invalid or store is not LIVE', async () => {
    const invalidResponse = await handleStoreManifestGet('../etc/passwd', {
      fetchManifest: vi.fn(),
    });
    expect(invalidResponse.status).toBe(404);

    const notFoundResponse = await handleStoreManifestGet('draft-store', {
      fetchManifest: vi.fn().mockRejectedValue(new ApiError(404, 'STORE_NOT_FOUND', 'Not found')),
    });
    expect(notFoundResponse.status).toBe(404);
  });

  it('returns 503 with Cache-Control: no-store when upstream API is unreachable', async () => {
    const response = await handleStoreManifestGet('ravi-stores', {
      fetchManifest: vi.fn().mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'Offline')),
    });
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('resolves Next.js App Router GET params and rejects invalid slugs with 404', async () => {
    const response = await GET(new Request('http://localhost:3000/bad/manifest.webmanifest'), {
      params: Promise.resolve({ store: 'invalid slug!' }),
    });
    expect(response.status).toBe(404);
  });
});
