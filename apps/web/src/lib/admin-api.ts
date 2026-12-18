import {
  EscalationConfigSchema,
  type AdminAuditLogsQuery,
  type AdminCustomItemsQuery,
  type AdminImportMasterCatalogInput,
  type AdminMasterCatalogQuery,
  type AdminOrdersMonitorQuery,
  type AdminReviewCustomItemInput,
  type AdminStoresQuery,
  type AdminUpdateMasterProductInput,
  type AdminUpdateStoreStatusInput,
  type AuditActorType,
  type FulfillmentType,
  type MasterProductStatus,
  type OrderStatus,
  type PaymentMethod,
  type ProductReviewStatus,
  type StoreStatus,
  type StoreVertical,
  type UnitType,
  type UpdateFeatureFlagInput,
} from '@paramkirana/shared';
import { ApiError, type ApiRequestOptions, apiRequest, isApiError } from './api-client';
import type { PaymentStatus } from './api-types';

export interface AdminStoreRow {
  id: string;
  slug: string;
  vertical: StoreVertical;
  name: string;
  city: string;
  pincode: string;
  addressLine: string;
  fssaiNumber: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  logoUrl: string | null;
  status: StoreStatus;
  isOpenNow: boolean;
  phoneMasked: string;
  productCount: number;
  orderCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStoresResponse {
  stores: AdminStoreRow[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CatalogImportRowError {
  row: number;
  code: 'VALIDATION_ERROR' | 'RESTRICTED_ITEM_BLOCKED' | 'UNKNOWN_CATEGORY';
  message: string;
  field?: string;
}

export interface AdminImportCatalogSummary {
  batchId: string;
  createdCount: number;
  updatedCount: number;
  totalRows: number;
}

export interface AdminMasterProductView {
  id: string;
  categoryId: string;
  vertical: StoreVertical;
  brand: string;
  nameEn: string;
  nameKn: string;
  synonyms: string[];
  unitType: UnitType;
  variantGroupId: string | null;
  variantLabel: string | null;
  attributesJson: unknown;
  packSizeLabel: string;
  mrpPaise: number;
  barcodes: string[];
  imageUrl: string | null;
  gstRateBps: number | null;
  hsnCode: string | null;
  fssaiCategory: string | null;
  manufacturer: string | null;
  packer: string | null;
  countryOfOrigin: string;
  netQuantityLabel: string;
  isRestricted: boolean;
  status: MasterProductStatus;
  createdAt: string;
  updatedAt: string;
  category?: {
    id: string;
    slug: string;
    nameEn: string;
    nameKn: string;
  };
}

export interface AdminMasterCatalogResponse {
  products: AdminMasterProductView[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AdminCustomItemView {
  id: string;
  storeId: string;
  masterProductId: string | null;
  customNameEn: string | null;
  customNameKn: string | null;
  customImageUrl: string | null;
  categoryId: string;
  pricePaise: number;
  mrpPaise: number;
  unitType: UnitType;
  weightStepsGrams: number[];
  attributesJson: unknown;
  inStock: boolean;
  isFeatured: boolean;
  reviewStatus: ProductReviewStatus;
  updatedAt: string;
  store: { id: string; slug: string; name: string; city: string };
  category: { id: string; slug: string; nameEn: string; nameKn: string };
}

export interface AdminReviewCustomItemResult {
  item: {
    id: string;
    storeId: string;
    masterProductId: string | null;
    reviewStatus: ProductReviewStatus;
    inStock: boolean;
    updatedAt: string;
  };
}

export interface AdminCustomItemsResponse {
  items: AdminCustomItemView[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AdminFeatureFlagOverrideView {
  id: string;
  flagId: string;
  scopeType: 'CITY' | 'STORE';
  scopeId: string;
  value: unknown;
  updatedAt: string;
}

export interface AdminFeatureFlagView {
  id: string;
  key: string;
  description: string;
  defaultValue: unknown;
  killSwitch: boolean;
  updatedAt: string;
  overrides: AdminFeatureFlagOverrideView[];
}

export interface AdminOrderMonitorRow {
  id: string;
  orderNumber: string;
  storeId: string;
  store: { id: string; slug: string; name: string; city: string };
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalPaise: number;
  itemCount: number;
  placedAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  placedAgeSeconds: number;
  isStuckPlaced: boolean;
  customer: {
    id: string;
    name: string | null;
    phoneMasked: string;
  };
}

export interface AdminOrderMonitorResponse {
  orders: AdminOrderMonitorRow[];
  stuckPlacedCount: number;
  totalCount: number;
}

export interface AdminAuditLogView {
  id: string;
  storeId: string | null;
  actorUserId: string | null;
  actorType: AuditActorType;
  action: string;
  toolName: string | null;
  agentActionId: string | null;
  entityType: string;
  entityId: string;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
}

export interface AdminAuditLogsResponse {
  logs: AdminAuditLogView[];
  nextCursor: string | null;
  hasMore: boolean;
}

type AdminRequestOptions = Omit<ApiRequestOptions, 'method' | 'body'> & { accessToken: string };

function buildAdminQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded.length > 0 ? `?${encoded}` : '';
}

export const adminApiClient = {
  listStores(
    query: Partial<AdminStoresQuery>,
    options: AdminRequestOptions,
  ): Promise<AdminStoresResponse> {
    const qs = buildAdminQuery({
      status: query.status,
      city: query.city,
      pincode: query.pincode,
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<AdminStoresResponse>(`/api/v1/admin/stores${qs}`, options);
  },

  updateStoreStatus(
    storeId: string,
    payload: AdminUpdateStoreStatusInput,
    options: AdminRequestOptions,
  ): Promise<{ store: Partial<AdminStoreRow> & { id: string; status: StoreStatus } }> {
    return apiRequest<{ store: Partial<AdminStoreRow> & { id: string; status: StoreStatus } }>(
      `/api/v1/admin/stores/${encodeURIComponent(storeId)}/status`,
      { ...options, method: 'PATCH', body: payload },
    );
  },

  listMasterCatalog(
    query: Partial<AdminMasterCatalogQuery>,
    options: AdminRequestOptions,
  ): Promise<AdminMasterCatalogResponse> {
    const qs = buildAdminQuery({
      q: query.q,
      categoryId: query.categoryId,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<AdminMasterCatalogResponse>(`/api/v1/admin/master-catalog${qs}`, options);
  },

  importMasterCatalog(
    payload: AdminImportMasterCatalogInput,
    options: AdminRequestOptions,
  ): Promise<AdminImportCatalogSummary> {
    return apiRequest<AdminImportCatalogSummary>('/api/v1/admin/master-catalog/import', {
      ...options,
      method: 'POST',
      body: payload,
    });
  },

  updateMasterProduct(
    productId: string,
    payload: AdminUpdateMasterProductInput,
    options: AdminRequestOptions,
  ): Promise<{ product: AdminMasterProductView }> {
    return apiRequest<{ product: AdminMasterProductView }>(
      `/api/v1/admin/master-catalog/${encodeURIComponent(productId)}`,
      { ...options, method: 'PATCH', body: payload },
    );
  },

  listCustomItems(
    query: Partial<AdminCustomItemsQuery>,
    options: AdminRequestOptions,
  ): Promise<AdminCustomItemsResponse> {
    const qs = buildAdminQuery({
      reviewStatus: query.reviewStatus,
      storeId: query.storeId,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<AdminCustomItemsResponse>(`/api/v1/admin/custom-items${qs}`, options);
  },

  reviewCustomItem(
    storeProductId: string,
    payload: AdminReviewCustomItemInput,
    options: AdminRequestOptions,
  ): Promise<AdminReviewCustomItemResult> {
    return apiRequest<AdminReviewCustomItemResult>(
      `/api/v1/admin/custom-items/${encodeURIComponent(storeProductId)}/review`,
      { ...options, method: 'POST', body: payload },
    );
  },

  listFeatureFlags(options: AdminRequestOptions): Promise<{ flags: AdminFeatureFlagView[] }> {
    return apiRequest<{ flags: AdminFeatureFlagView[] }>('/api/v1/admin/feature-flags', options);
  },

  updateFeatureFlag(
    key: string,
    payload: UpdateFeatureFlagInput,
    options: AdminRequestOptions,
  ): Promise<{ flag: AdminFeatureFlagView }> {
    return apiRequest<{ flag: AdminFeatureFlagView }>(
      `/api/v1/admin/feature-flags/${encodeURIComponent(key)}`,
      { ...options, method: 'PUT', body: payload },
    );
  },

  monitorOrders(
    query: Partial<AdminOrdersMonitorQuery>,
    options: AdminRequestOptions,
  ): Promise<AdminOrderMonitorResponse> {
    const qs = buildAdminQuery({
      status: query.status,
      storeId: query.storeId,
      onlyStuck: query.onlyStuck !== undefined ? String(query.onlyStuck) : undefined,
      limit: query.limit,
    });
    return apiRequest<AdminOrderMonitorResponse>(`/api/v1/admin/orders/monitor${qs}`, options);
  },

  listAuditLogs(
    query: Partial<AdminAuditLogsQuery>,
    options: AdminRequestOptions,
  ): Promise<AdminAuditLogsResponse> {
    const qs = buildAdminQuery({
      storeId: query.storeId,
      actorType: query.actorType,
      action: query.action,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiRequest<AdminAuditLogsResponse>(`/api/v1/admin/audit-logs${qs}`, options);
  },
};

export function extractCatalogImportErrors(error: unknown): CatalogImportRowError[] {
  if (!isApiError(error)) {
    return [];
  }
  const details = (error as ApiError).details;
  if (typeof details !== 'object' || details === null) {
    return [];
  }
  const maybeErrors = (details as { errors?: unknown }).errors;
  if (!Array.isArray(maybeErrors)) {
    return [];
  }
  const parsed: CatalogImportRowError[] = [];
  for (const entry of maybeErrors) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const rowObj = entry as Partial<CatalogImportRowError>;
    if (
      typeof rowObj.row === 'number' &&
      typeof rowObj.code === 'string' &&
      typeof rowObj.message === 'string'
    ) {
      parsed.push({
        row: rowObj.row,
        code: rowObj.code as CatalogImportRowError['code'],
        message: rowObj.message,
        ...(typeof rowObj.field === 'string' ? { field: rowObj.field } : {}),
      });
    }
  }
  return parsed;
}

export function parseEscalationStepsInput(
  rawValues: readonly string[],
): { stepsSec: [number, number, number, number, number] } | null {
  if (rawValues.length !== 5 || rawValues.some((v) => v.trim().length === 0)) {
    return null;
  }
  const numbers = rawValues.map((v) => Number(v.trim()));
  const parsed = EscalationConfigSchema.safeParse({ stepsSec: numbers });
  return parsed.success ? parsed.data : null;
}

export function extractEscalationSteps(value: unknown): [number, number, number, number, number] {
  const parsed = EscalationConfigSchema.safeParse(value);
  if (parsed.success) {
    return parsed.data.stepsSec;
  }
  return [0, 60, 120, 180, 300];
}

export function formatJsonForDiff(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'ADMIN';
}
