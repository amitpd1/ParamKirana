import type {
  CancelOrderInput,
  CreateCustomerAddressInput,
  PlaceOrderInput,
  RecordAdEventInput,
  UpsertCartInput,
} from '@paramkirana/shared';
import type {
  CancelOrderResponse,
  CustomerAddressView,
  CustomerOrderDetail,
  CustomerOrdersListResponse,
  DeliveryHelperCompleteResponse,
  DeliveryHelperOrderView,
  DpdpDataExportResponse,
  DpdpDeleteAccountResponse,
  OtpRequestResponse,
  OtpVerifyResponse,
  RecordAdEventResult,
  RefreshTokenResponse,
  ReorderResponse,
  StorefrontCatalogResponse,
  StorefrontManifest,
  StorefrontProfile,
  StoresByPincodeResponse,
  ValidatedCartResponse,
} from './api-types';

const DEFAULT_API_BASE_URL = 'http://localhost:4000';
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getApiBaseUrl(): string {
  const isServer = typeof window === 'undefined';
  const raw = isServer
    ? (process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL)
    : (process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL);
  return raw.replace(/\/+$/, '');
}

export function getSocketBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SOCKET_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  timeoutMs?: number;
  cache?: RequestCache;
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface ErrorPayload {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  issues?: unknown;
}

function parseErrorPayload(payload: unknown, fallbackStatus: number): {
  code: string;
  message: string;
  details: unknown;
} {
  if (typeof payload === 'object' && payload !== null) {
    const obj = payload as ErrorPayload;
    const code = typeof obj.code === 'string' && obj.code.length > 0 ? obj.code : `HTTP_${fallbackStatus}`;
    let message = `Request failed with status ${fallbackStatus}`;
    if (typeof obj.message === 'string' && obj.message.length > 0) {
      message = obj.message;
    } else if (Array.isArray(obj.message) && typeof obj.message[0] === 'string') {
      message = obj.message[0];
    } else if (
      Array.isArray(obj.issues) &&
      typeof obj.issues[0] === 'object' &&
      obj.issues[0] !== null &&
      typeof (obj.issues[0] as { message?: unknown }).message === 'string'
    ) {
      message = (obj.issues[0] as { message: string }).message;
    }
    return { code, message, details: obj.details ?? obj };
  }
  return {
    code: `HTTP_${fallbackStatus}`,
    message: `Request failed with status ${fallbackStatus}`,
    details: undefined,
  };
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded.length > 0 ? `?${encoded}` : '';
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const baseUrl = (options.baseUrl ?? getApiBaseUrl()).replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;
  const fetchFn = options.fetchImpl ?? fetch;

  const headers = new Headers({
    Accept: 'application/json',
  });
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }

  if (options.accessToken) {
    headers.set('Authorization', `Bearer ${options.accessToken}`);
  }

  let bodyString: string | undefined;
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    bodyString = JSON.stringify(options.body);
  }

  const credentials =
    options.credentials ?? (typeof window !== 'undefined' ? 'include' : undefined);

  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  let signal = options.signal;
  if (timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    if (signal && typeof AbortSignal.any === 'function') {
      signal = AbortSignal.any([signal, timeoutSignal]);
    } else if (!signal) {
      signal = timeoutSignal;
    }
  }

  const init: RequestInit & { next?: ApiRequestOptions['next'] } = {
    method: options.method ?? 'GET',
    headers,
    ...(credentials ? { credentials } : {}),
    ...(bodyString !== undefined ? { body: bodyString } : {}),
    ...(signal ? { signal } : {}),
    ...(options.cache ? { cache: options.cache } : {}),
    ...(options.next ? { next: options.next } : {}),
  };

  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch (error) {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach API server.', error);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('json');
  let parsedBody: unknown = undefined;

  if (response.status !== 204) {
    if (isJson) {
      try {
        parsedBody = await response.json();
      } catch {
        parsedBody = undefined;
      }
    } else {
      try {
        const text = await response.text();
        parsedBody = text.length > 0 ? text : undefined;
      } catch {
        parsedBody = undefined;
      }
    }
  }

  if (!response.ok) {
    const { code, message, details } = parseErrorPayload(parsedBody, response.status);
    throw new ApiError(response.status, code, message, details);
  }

  return parsedBody as T;
}

export interface StorefrontCatalogQueryParams {
  q?: string;
  categoryId?: string;
  featured?: boolean;
  cursor?: string;
  limit?: number;
}

export interface CustomerOrdersQueryParams {
  storeSlug?: string;
  cursor?: string;
  limit?: number;
}

export interface OtpRequestPayload {
  phone: string;
  purpose?: 'LOGIN' | 'CHECKOUT';
  roleHint?: 'CUSTOMER' | 'OWNER' | 'STAFF' | 'ADMIN';
}

export interface OtpVerifyPayload {
  phone: string;
  code: string;
  purpose?: 'LOGIN' | 'CHECKOUT';
  deviceId: string;
  platform?: 'WEB' | 'ANDROID' | 'IOS';
  consentVersion?: string;
  language?: 'en' | 'kn';
  isAge18Plus: true;
  name?: string;
}

export interface RefreshTokenPayload {
  refreshToken: string;
  deviceId: string;
}

export const apiClient = {
  findStoresByPincode(
    pincode: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<StoresByPincodeResponse> {
    const query = buildQueryString({ pincode });
    return apiRequest<StoresByPincodeResponse>(`/api/v1/stores/by-pincode${query}`, options);
  },

  getStorefrontProfile(
    slug: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<StorefrontProfile> {
    return apiRequest<StorefrontProfile>(
      `/api/v1/storefront/${encodeURIComponent(slug)}`,
      options,
    );
  },

  getStorefrontCatalog(
    slug: string,
    query: StorefrontCatalogQueryParams = {},
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<StorefrontCatalogResponse> {
    const qs = buildQueryString({
      q: query.q,
      categoryId: query.categoryId,
      featured: query.featured,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<StorefrontCatalogResponse>(
      `/api/v1/storefront/${encodeURIComponent(slug)}/catalog${qs}`,
      options,
    );
  },

  getStorefrontManifest(
    slug: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<StorefrontManifest> {
    return apiRequest<StorefrontManifest>(
      `/api/v1/storefront/${encodeURIComponent(slug)}/manifest`,
      options,
    );
  },

  recordAdEvent(
    slug: string,
    payload: RecordAdEventInput,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<RecordAdEventResult> {
    return apiRequest<RecordAdEventResult>(
      `/api/v1/storefront/${encodeURIComponent(slug)}/ad-events`,
      { ...options, method: 'POST', body: payload },
    );
  },

  requestOtp(
    payload: OtpRequestPayload,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<OtpRequestResponse> {
    return apiRequest<OtpRequestResponse>('/api/v1/auth/otp/request', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  verifyOtp(
    payload: OtpVerifyPayload,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<OtpVerifyResponse> {
    return apiRequest<OtpVerifyResponse>('/api/v1/auth/otp/verify', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  refreshSession(
    payload: RefreshTokenPayload,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<RefreshTokenResponse> {
    return apiRequest<RefreshTokenResponse>('/api/v1/auth/refresh', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  logout(
    payload: { refreshToken?: string },
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ loggedOut: true }> {
    return apiRequest<{ loggedOut: true }>('/api/v1/auth/logout', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  upsertCart(
    slug: string,
    payload: UpsertCartInput,
    options?: Omit<ApiRequestOptions, 'method' | 'body'> & { cartSessionToken?: string },
  ): Promise<ValidatedCartResponse> {
    const { cartSessionToken, headers, ...restOptions } = options ?? {};
    return apiRequest<ValidatedCartResponse>(
      `/api/v1/storefront/${encodeURIComponent(slug)}/cart`,
      {
        ...restOptions,
        headers: {
          ...headers,
          ...(cartSessionToken ? { 'x-cart-session': cartSessionToken } : {}),
        },
        method: 'PUT',
        body: payload,
      },
    );
  },

  placeOrder(
    slug: string,
    payload: PlaceOrderInput,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ order: CustomerOrderDetail }> {
    return apiRequest<{ order: CustomerOrderDetail }>(
      `/api/v1/storefront/${encodeURIComponent(slug)}/orders`,
      { ...options, method: 'POST', body: payload },
    );
  },

  listCustomerOrders(
    query: CustomerOrdersQueryParams,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<CustomerOrdersListResponse> {
    const qs = buildQueryString({
      storeSlug: query.storeSlug,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<CustomerOrdersListResponse>(`/api/v1/customer/orders${qs}`, options);
  },

  getCustomerOrder(
    orderId: string,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ order: CustomerOrderDetail }> {
    return apiRequest<{ order: CustomerOrderDetail }>(
      `/api/v1/customer/orders/${encodeURIComponent(orderId)}`,
      options,
    );
  },

  cancelCustomerOrder(
    orderId: string,
    payload: CancelOrderInput,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<CancelOrderResponse> {
    return apiRequest<CancelOrderResponse>(
      `/api/v1/customer/orders/${encodeURIComponent(orderId)}/cancel`,
      { ...options, method: 'POST', body: payload },
    );
  },

  reorderCustomerOrder(
    orderId: string,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<ReorderResponse> {
    return apiRequest<ReorderResponse>(
      `/api/v1/customer/orders/${encodeURIComponent(orderId)}/reorder`,
      { ...options, method: 'POST' },
    );
  },

  listCustomerAddresses(
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ addresses: CustomerAddressView[] }> {
    return apiRequest<{ addresses: CustomerAddressView[] }>('/api/v1/customer/addresses', options);
  },

  createCustomerAddress(
    payload: CreateCustomerAddressInput,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ address: CustomerAddressView }> {
    return apiRequest<{ address: CustomerAddressView }>('/api/v1/customer/addresses', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  deleteCustomerAddress(
    addressId: string,
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<{ deleted: true; addressId: string }> {
    return apiRequest<{ deleted: true; addressId: string }>(
      `/api/v1/customer/addresses/${encodeURIComponent(addressId)}`,
      { ...options, method: 'DELETE' },
    );
  },

  exportMyData(
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<DpdpDataExportResponse> {
    return apiRequest<DpdpDataExportResponse>('/api/v1/me/data-export', options);
  },

  deleteMyAccount(
    options: Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string },
  ): Promise<DpdpDeleteAccountResponse> {
    return apiRequest<DpdpDeleteAccountResponse>('/api/v1/me/account', {
      ...options,
      method: 'DELETE',
    });
  },

  getDeliveryLink(
    token: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<DeliveryHelperOrderView> {
    return apiRequest<DeliveryHelperOrderView>(
      `/api/v1/delivery-link/${encodeURIComponent(token)}`,
      options,
    );
  },

  completeDeliveryLink(
    token: string,
    payload: { paymentReceived: boolean; paymentMethod?: 'CASH' | 'UPI_DIRECT' },
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ): Promise<DeliveryHelperCompleteResponse> {
    return apiRequest<DeliveryHelperCompleteResponse>(
      `/api/v1/delivery-link/${encodeURIComponent(token)}/delivered`,
      { ...options, method: 'POST', body: payload },
    );
  },
};
