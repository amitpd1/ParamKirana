import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient, apiRequest } from './api-client';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

describe('typed web API client', () => {
  it('encodes store slug and query params on catalog requests', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        storeId: 'store-1',
        storeSlug: 'ravi-stores',
        items: [],
        nextCursor: null,
        hasMore: false,
        query: 'togari bele',
      }),
    );

    const result = await apiClient.getStorefrontCatalog(
      'ravi-stores',
      { q: 'togari bele', featured: true, limit: 20 },
      { baseUrl: 'http://api.local:4000/', fetchImpl: fetchMock },
    );

    expect(result.storeSlug).toBe('ravi-stores');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] ?? [];
    expect(calledUrl).toBe(
      'http://api.local:4000/api/v1/storefront/ravi-stores/catalog?q=togari+bele&featured=true&limit=20',
    );
    expect(calledInit?.method).toBe('GET');
    expect(calledInit?.credentials).toBeUndefined();
  });

  it('attaches bearer token and JSON body on authenticated mutations', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ deleted: true, addressId: 'addr-1' }),
    );

    await apiClient.deleteCustomerAddress('addr-1', {
      accessToken: 'jwt-token-123',
      baseUrl: 'http://api.local:4000',
      fetchImpl: fetchMock,
    });

    const [, init] = fetchMock.mock.calls[0] ?? [];
    const headers = init?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer jwt-token-123');
    expect(init?.method).toBe('DELETE');
  });

  it('matches wrapped order and cancel response shapes and preserves validation issues', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          order: { id: 'ord-1', orderNumber: 'PK-1', status: 'PLACED' },
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          orderId: 'ord-1',
          status: 'CANCELLED',
          cancelledAt: '2026-12-18T08:00:00.000Z',
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(
          {
            code: 'VALIDATION_ERROR',
            issues: [{ path: ['pincode'], message: 'Pincode must be 6 digits' }],
          },
          400,
        ),
      );

    const placed = await apiClient.placeOrder(
      'ravi-stores',
      {
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        items: [{ storeProductId: 'sp-1', quantity: 1 }],
      },
      { accessToken: 'tok', baseUrl: 'http://api.local:4000', fetchImpl: fetchMock },
    );
    expect(placed.order.id).toBe('ord-1');

    const cancelled = await apiClient.cancelCustomerOrder(
      'ord-1',
      { reason: 'Changed mind' },
      { accessToken: 'tok', baseUrl: 'http://api.local:4000', fetchImpl: fetchMock },
    );
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.orderId).toBe('ord-1');

    await expect(
      apiRequest('/api/v1/customer/addresses', {
        method: 'POST',
        body: {},
        baseUrl: 'http://api.local:4000',
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Pincode must be 6 digits',
      details: {
        code: 'VALIDATION_ERROR',
        issues: [{ path: ['pincode'], message: 'Pincode must be 6 digits' }],
      },
    });
  });

  it('throws structured ApiError on non-2xx responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse(
        { code: 'STORE_CLOSED', message: 'Store is currently closed.', details: { slug: 'ravi' } },
        409,
      ),
    );

    await expect(
      apiRequest('/api/v1/storefront/ravi/orders', {
        method: 'POST',
        body: { items: [] },
        baseUrl: 'http://api.local:4000',
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'STORE_CLOSED',
      message: 'Store is currently closed.',
    });
  });

  it('wraps network failures in ApiError with status 0 and NETWORK_ERROR code', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    try {
      await apiRequest('/api/v1/storefront/ravi', {
        baseUrl: 'http://api.local:4000',
        fetchImpl: fetchMock,
      });
      expect.unreachable('Expected ApiError to be thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(0);
      expect((error as ApiError).code).toBe('NETWORK_ERROR');
    }
  });
});
