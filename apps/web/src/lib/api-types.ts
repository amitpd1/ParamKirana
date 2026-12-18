import type {
  AdPageType,
  FulfillmentType,
  OrderStatus,
  PaymentMethod,
  StoreHours,
  StoreThemePalette,
  StoreVertical,
  UnitType,
  UserRole,
} from '@paramkirana/shared';

export interface StoreAdSlotView {
  slotKey: string;
  pageType: AdPageType;
  maxPerPage: number;
  houseOnly: boolean;
}

export interface RecordAdEventResult {
  recorded: boolean;
  eventId?: string;
  reason?: 'ADS_DISABLED';
}

export interface PincodeStoreCard {
  id: string;
  slug: string;
  vertical: StoreVertical;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  themePaletteKey: string;
  theme: StoreThemePalette;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  isOpenNow: boolean;
  supportsPickup: boolean;
  supportsDelivery: boolean;
  minOrderPaise: number;
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
  fssaiNumber: string | null;
  defaultLanguage: string;
}

export interface StoresByPincodeResponse {
  pincode: string;
  stores: PincodeStoreCard[];
}

export interface StorefrontCategorySummary {
  id: string;
  slug: string;
  nameEn: string;
  nameKn: string;
  iconUrl: string | null;
  sortOrder: number;
  itemCount: number;
}

export interface StorefrontProfile {
  id: string;
  slug: string;
  vertical: StoreVertical;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  themePaletteKey: string;
  theme: StoreThemePalette;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  fssaiNumber: string | null;
  isOpenNow: boolean;
  hours: StoreHours | null;
  deliveryRules: {
    supportsPickup: boolean;
    supportsDelivery: boolean;
    deliveryPincodes: string[];
    minOrderPaise: number;
    deliveryFeePaise: number;
    freeDeliveryAbovePaise: number | null;
  };
  upi: {
    upiId: string | null;
    upiPayeeName: string | null;
  };
  contact: {
    phone: string;
    whatsappOptIn: boolean;
    whatsappNumber: string | null;
  };
  defaultLanguage: string;
  featureFlags: Record<string, unknown>;
  adSlots: StoreAdSlotView[];
  categories: StorefrontCategorySummary[];
}

export interface StorefrontCatalogItem {
  id: string;
  storeId: string;
  masterProductId: string | null;
  categoryId: string;
  category: {
    id: string;
    slug: string;
    nameEn: string;
    nameKn: string;
  };
  brand: string | null;
  nameEn: string;
  nameKn: string | null;
  imageUrl: string | null;
  unitType: UnitType;
  packSizeLabel: string | null;
  netQuantityLabel: string | null;
  variantLabel: string | null;
  countryOfOrigin: string;
  manufacturer: string | null;
  pricePaise: number;
  mrpPaise: number;
  weightStepsGrams: number[];
  attributesJson: unknown;
  inStock: boolean;
  isFeatured: boolean;
}

export interface StorefrontCatalogResponse {
  storeId: string;
  storeSlug: string;
  items: StorefrontCatalogItem[];
  nextCursor: string | null;
  hasMore: boolean;
  query: string | null;
}

export interface StorefrontManifestIcon {
  src: string;
  sizes: string;
  type: string;
}

export interface StorefrontManifest {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  lang: string;
  icons: StorefrontManifestIcon[];
}

export interface OtpRequestResponse {
  sent: boolean;
  expiresInSeconds: number;
}

export interface AuthenticatedUserSummary {
  id: string;
  role: UserRole;
  name: string | null;
  phoneMasked: string;
  storeId: string | null;
}

export interface OtpVerifyResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUserSummary;
}

export interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string;
}

export interface CustomerAddressView {
  id: string;
  label: string;
  addressLine: string;
  landmark: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
  createdAt: string;
}

export interface ValidatedCartLine {
  storeProductId: string;
  nameEn: string;
  nameKn: string | null;
  imageUrl: string | null;
  unitType: UnitType;
  packSizeLabel: string | null;
  netQuantityLabel: string | null;
  unitPricePaise: number;
  mrpPaise: number;
  quantity: number;
  selectedWeightGrams: number | null;
  lineTotalPaise: number;
}

export interface CartTotalsSummary {
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  minOrderPaise: number;
  meetsMinOrder: boolean;
  shortfallForMinOrderPaise: number;
  freeDeliveryAbovePaise: number | null;
  amountForFreeDeliveryPaise: number;
}

export interface ValidatedCartResponse extends CartTotalsSummary {
  storeId: string;
  storeSlug: string;
  fulfillmentType: FulfillmentType;
  items: ValidatedCartLine[];
}

export type PaymentStatus = 'PENDING' | 'RECEIVED';

export interface CustomerOrderItemView {
  id: string;
  storeProductId: string;
  nameSnapshotEn: string;
  nameSnapshotKn: string | null;
  unitPricePaise: number;
  quantity: number;
  weightGrams: number | null;
  lineTotalPaise: number;
  status: 'ACTIVE' | 'UNAVAILABLE_REMOVED' | 'QUANTITY_ADJUSTED';
}

export interface CustomerOrderEventView {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: string;
  reason: string | null;
  createdAt: string;
}

export interface CustomerOrderStoreView {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  phone: string;
  whatsappOptIn: boolean;
  whatsappNumber: string | null;
  addressLine: string;
  landmark: string | null;
  city: string;
  pincode: string;
  upiId: string | null;
  upiPayeeName: string | null;
}

export interface CustomerOrderDetail {
  id: string;
  orderNumber: string;
  storeId: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  addressSnapshotJson: unknown;
  pickupCode: string | null;
  estimatedReadyMinutes: number | null;
  customerNote: string | null;
  placedAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  upiIntentUri: string | null;
  store: CustomerOrderStoreView;
  items: CustomerOrderItemView[];
  events: CustomerOrderEventView[];
}

export interface CancelOrderResponse {
  orderId: string;
  status: 'CANCELLED';
  cancelledAt: string;
}

export interface CustomerOrderSummaryStoreView {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  pincode: string;
}

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  storeId: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  itemCount: number;
  placedAt: string;
  completedAt: string | null;
  store: CustomerOrderSummaryStoreView;
  items: CustomerOrderItemView[];
}

export interface CustomerOrdersListResponse {
  orders: CustomerOrderSummary[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ReorderAvailableItem {
  storeProductId: string;
  nameEn: string;
  nameKn: string | null;
  quantity: number;
  selectedWeightGrams: number | null;
  previousUnitPricePaise: number;
  currentUnitPricePaise: number;
  lineTotalPaise: number;
  priceChanged: boolean;
  priceDeltaPaise: number;
}

export interface ReorderUnavailableItem {
  storeProductId: string;
  nameSnapshotEn: string;
  nameSnapshotKn: string | null;
  quantity: number;
  weightGrams: number | null;
  reason: 'OUT_OF_STOCK' | 'REMOVED' | 'WEIGHT_UNAVAILABLE';
}

export interface ReorderPriceChangedItem {
  storeProductId: string;
  nameEn: string;
  previousUnitPricePaise: number;
  currentUnitPricePaise: number;
  deltaPaise: number;
}

export interface ReorderResponse {
  storeId: string;
  storeSlug: string;
  fulfillmentType: FulfillmentType;
  availableItems: ReorderAvailableItem[];
  unavailableItems: ReorderUnavailableItem[];
  priceChangedItems: ReorderPriceChangedItem[];
  totals: CartTotalsSummary;
}

export interface DpdpDataExportResponse {
  exportedAtUtc: string;
  user: {
    id: string;
    role: UserRole;
    name: string | null;
    phoneMasked: string;
    isAgeVerified18: boolean;
    createdAt: string;
  };
  consents: Array<{
    id: string;
    purpose: string;
    version: string;
    language: string;
    granted: boolean;
    recordedAt: string;
  }>;
  addresses: Array<{
    id: string;
    label: string;
    addressLine: string;
    landmark: string;
    pincode: string;
    isDefault: boolean;
    createdAt: string;
  }>;
  ownedStores: Array<{
    id: string;
    slug: string;
    name: string;
    vertical: StoreVertical;
    status: string;
    addressLine: string;
    city: string;
    pincode: string;
    upiId: string | null;
    fssaiNumber: string | null;
    createdAt: string;
  }>;
  customerOrders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    fulfillmentType: FulfillmentType;
    placedAt: string;
  }>;
}

export interface DpdpDeleteAccountResponse {
  deleted: boolean;
  deletedAt: string;
  anonymized: boolean;
  sessionsRevoked: boolean;
}

export interface RealtimeOrderStatusChangedEvent {
  orderId: string;
  storeId: string;
  previousStatus: OrderStatus;
  status: OrderStatus;
  totalPaise: number;
  estimatedReadyMinutes?: number;
  updatedAt: string;
}

export interface RealtimeOrderItemChangeSummary {
  orderItemId: string;
  nameEn: string;
  quantity: number;
  lineTotalPaise: number;
}

export interface RealtimeOrderItemsUpdatedEvent {
  orderId: string;
  storeId: string;
  removedItems: RealtimeOrderItemChangeSummary[];
  adjustedItems: RealtimeOrderItemChangeSummary[];
  newTotalPaise: number;
  updatedAt: string;
}

export interface RealtimeStoreFlagsUpdatedEvent {
  storeId?: string;
  flags: Record<string, unknown>;
}

export interface DeliveryHelperItemView {
  id: string;
  nameEn: string;
  nameKn: string | null;
  quantity: number;
  weightGrams: number | null;
  lineTotalPaise: number;
}

export interface DeliveryHelperOrderView {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  storeName: string;
  storePhoneMasked: string;
  customerName: string | null;
  customerPhoneMasked: string;
  addressSnapshot: unknown;
  customerNote: string | null;
  items: DeliveryHelperItemView[];
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountToCollectPaise: number;
  expiresAt: string;
}

export interface DeliveryHelperCompleteResponse {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  completedAt: string;
}
