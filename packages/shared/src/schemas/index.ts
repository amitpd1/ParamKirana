import { z } from 'zod';
import { FulfillmentTypeSchema, OrderStatusSchema } from '../order-state.js';

export const USER_ROLES = ['CUSTOMER', 'OWNER', 'STAFF', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const UserRoleSchema = z.enum(USER_ROLES);

export const STORE_VERTICALS = [
  'GROCERY',
  'PRODUCE',
  'BAKERY',
  'STATIONERY',
  'HARDWARE',
  'APPAREL',
  'ELECTRONICS',
  'GENERAL',
] as const;
export type StoreVertical = (typeof STORE_VERTICALS)[number];
export const StoreVerticalSchema = z.enum(STORE_VERTICALS);

export const FOOD_VERTICALS: ReadonlySet<StoreVertical> = new Set([
  'GROCERY',
  'PRODUCE',
  'BAKERY',
]);

export function verticalRequiresFssai(vertical: StoreVertical): boolean {
  return FOOD_VERTICALS.has(vertical);
}

export const STORE_STATUSES = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'LIVE',
  'SUSPENDED',
] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];
export const StoreStatusSchema = z.enum(STORE_STATUSES);

export const UNIT_TYPES = [
  'PACKED',
  'LOOSE_WEIGHT',
  'LOOSE_VOLUME',
  'PIECE',
  'VARIANT',
] as const;
export type UnitType = (typeof UNIT_TYPES)[number];
export const UnitTypeSchema = z.enum(UNIT_TYPES);

export const PAYMENT_METHODS = ['CASH', 'UPI_DIRECT'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);

export const ORDER_ROUTING_MODES = [
  'DIRECT',
  'ASSOCIATE_FALLBACK',
  'SPLIT_FULFILLMENT',
] as const;
export type OrderRoutingMode = (typeof ORDER_ROUTING_MODES)[number];
export const OrderRoutingModeSchema = z.enum(ORDER_ROUTING_MODES);

export const IndianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Must be a valid 10-digit Indian mobile number')
  .transform((val) => (val.startsWith('+91') ? val : `+91${val}`));

export const IndianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Must be a valid 6-digit Indian pincode');

// --- Auth Schemas ---
export const OtpRequestSchema = z.object({
  phone: IndianPhoneSchema,
  purpose: z.enum(['LOGIN', 'CHECKOUT']).default('LOGIN'),
  roleHint: UserRoleSchema.optional(),
});

export const OtpVerifySchema = z.object({
  phone: IndianPhoneSchema,
  code: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  purpose: z.enum(['LOGIN', 'CHECKOUT']).default('LOGIN'),
  deviceId: z.string().min(4).max(128),
  platform: z.enum(['WEB', 'ANDROID', 'IOS']).default('WEB'),
  consentVersion: z.string().min(1).max(32).default('1.0'),
  language: z.enum(['en', 'kn']).default('en'),
  isAge18Plus: z.literal(true),
  name: z.string().trim().min(1).max(80).optional(),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(16),
  deviceId: z.string().min(4).max(128),
});

export const RegisterDeviceTokenSchema = z.object({
  deviceId: z.string().min(4).max(128),
  fcmToken: z.string().min(10).max(512),
  platform: z.enum(['ANDROID', 'IOS', 'WEB']).default('ANDROID'),
  ramMb: z.number().int().positive().max(65_536).optional(),
  androidApiLevel: z.number().int().positive().max(100).optional(),
  abi: z.string().max(32).optional(),
  manufacturer: z.string().max(64).optional(),
});

// --- Store & Catalog Schemas ---
export const THEME_PALETTE_KEYS = [
  'emerald',
  'saffron',
  'indigo',
  'terracotta',
  'slate',
] as const;
export type ThemePaletteKey = (typeof THEME_PALETTE_KEYS)[number];
export const ThemePaletteKeySchema = z.enum(THEME_PALETTE_KEYS);

const TimeHHMMSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in 24-hour HH:MM format');

export const StoreDayHoursSchema = z.object({
  open: z.boolean(),
  openTime: TimeHHMMSchema,
  closeTime: TimeHHMMSchema,
});

export const StoreHoursSchema = z.object({
  mon: StoreDayHoursSchema,
  tue: StoreDayHoursSchema,
  wed: StoreDayHoursSchema,
  thu: StoreDayHoursSchema,
  fri: StoreDayHoursSchema,
  sat: StoreDayHoursSchema,
  sun: StoreDayHoursSchema,
});
export type StoreHours = z.infer<typeof StoreHoursSchema>;

export const DEFAULT_STORE_HOURS: StoreHours = {
  mon: { open: true, openTime: '07:00', closeTime: '22:00' },
  tue: { open: true, openTime: '07:00', closeTime: '22:00' },
  wed: { open: true, openTime: '07:00', closeTime: '22:00' },
  thu: { open: true, openTime: '07:00', closeTime: '22:00' },
  fri: { open: true, openTime: '07:00', closeTime: '22:00' },
  sat: { open: true, openTime: '07:00', closeTime: '22:00' },
  sun: { open: true, openTime: '07:00', closeTime: '22:00' },
};

export const CreateStoreSchema = z.object({
  name: z.string().trim().min(2).max(100),
  vertical: StoreVerticalSchema.default('GROCERY'),
  tagline: z.string().trim().max(140).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  bannerUrl: z.string().trim().max(500).optional(),
  themePaletteKey: ThemePaletteKeySchema.default('emerald'),
  addressLine: z.string().trim().min(4).max(240),
  landmark: z.string().trim().max(140).optional(),
  city: z.string().trim().min(2).max(80),
  pincode: IndianPincodeSchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  fssaiNumber: z.string().trim().regex(/^\d{14}$/, 'FSSAI number must be 14 digits').optional(),
  upiId: z.string().trim().min(3).max(100).optional(),
  upiPayeeName: z.string().trim().min(2).max(100).optional(),
  whatsappNumber: IndianPhoneSchema.optional(),
  whatsappOptIn: z.boolean().default(false),
  hoursJson: StoreHoursSchema.optional(),
  supportsPickup: z.boolean().default(true),
  supportsDelivery: z.boolean().default(true),
  deliveryPincodes: z.array(IndianPincodeSchema).default([]),
  minOrderPaise: z.number().int().min(0).default(0),
  deliveryFeePaise: z.number().int().min(0).default(0),
  freeDeliveryAbovePaise: z.number().int().min(0).optional(),
  defaultLanguage: z.enum(['en', 'kn']).default('en'),
});

export const UpdateStoreSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  tagline: z.string().trim().max(140).nullable().optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  bannerUrl: z.string().trim().max(500).nullable().optional(),
  themePaletteKey: ThemePaletteKeySchema.optional(),
  whatsappNumber: IndianPhoneSchema.nullable().optional(),
  whatsappOptIn: z.boolean().optional(),
  addressLine: z.string().trim().min(4).max(240).optional(),
  landmark: z.string().trim().max(140).nullable().optional(),
  city: z.string().trim().min(2).max(80).optional(),
  pincode: IndianPincodeSchema.optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  fssaiNumber: z
    .string()
    .trim()
    .regex(/^\d{14}$/, 'FSSAI number must be 14 digits')
    .nullable()
    .optional(),
  upiId: z.string().trim().min(3).max(100).nullable().optional(),
  upiPayeeName: z.string().trim().min(2).max(100).nullable().optional(),
  isOpenNow: z.boolean().optional(),
  hoursJson: StoreHoursSchema.optional(),
  supportsPickup: z.boolean().optional(),
  supportsDelivery: z.boolean().optional(),
  deliveryPincodes: z.array(IndianPincodeSchema).optional(),
  minOrderPaise: z.number().int().min(0).optional(),
  deliveryFeePaise: z.number().int().min(0).optional(),
  freeDeliveryAbovePaise: z.number().int().min(0).nullable().optional(),
  defaultLanguage: z.enum(['en', 'kn']).optional(),
});

export const BulkAddCatalogSchema = z.object({
  items: z
    .array(
      z.object({
        masterProductId: z.string().uuid(),
        pricePaise: z.number().int().positive().optional(),
      }),
    )
    .min(1)
    .max(500),
  defaultDiscountPercent: z.number().min(0).max(50).default(0),
});

export const UpdateStoreProductSchema = z.object({
  pricePaise: z.number().int().positive().max(100_000_000).optional(),
  inStock: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  weightStepsGrams: z.array(z.number().int().min(50).max(25_000)).min(1).max(6).optional(),
  attributesJson: z.record(z.unknown()).optional(),
});

export const CreateCustomItemSchema = z.object({
  nameEn: z.string().trim().min(2).max(120),
  nameKn: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid(),
  pricePaise: z.number().int().positive().max(100_000_000),
  mrpPaise: z.number().int().positive().max(100_000_000).optional(),
  unitType: UnitTypeSchema.default('PACKED'),
  weightStepsGrams: z.array(z.number().int().min(50).max(25_000)).min(1).max(6).optional(),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val.startsWith('/uploads/') || val.startsWith('https://') || val.startsWith('http://'),
      'Image URL must be an http(s) URL or /uploads/ path',
    )
    .optional(),
  attributesJson: z.record(z.unknown()).optional(),
});

export const OwnerMasterCatalogQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
  q: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const OwnerCatalogItemsQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  categoryId: z.string().uuid().optional(),
  inStock: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  updatedSince: z.string().datetime({ offset: true }).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

// --- Cart & Order Schemas ---
export const CartItemInputSchema = z.object({
  storeProductId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  selectedWeightGrams: z.number().int().min(50).max(25_000).optional(),
});

export const UpsertCartSchema = z.object({
  fulfillmentType: FulfillmentTypeSchema.default('PICKUP'),
  items: z.array(CartItemInputSchema).max(100),
});

export const DeliveryAddressSnapshotSchema = z.object({
  label: z.string().trim().max(40).default('Home'),
  addressLine: z.string().trim().min(4).max(240),
  landmark: z.string().trim().min(2).max(140),
  pincode: IndianPincodeSchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const PlaceOrderSchema = z.object({
  fulfillmentType: FulfillmentTypeSchema,
  paymentMethod: PaymentMethodSchema.default('CASH'),
  items: z.array(CartItemInputSchema).min(1).max(100),
  deliveryAddress: DeliveryAddressSnapshotSchema.optional(),
  customerNote: z.string().trim().max(240).optional(),
});

export const AcceptOrderSchema = z.object({
  estimatedReadyMinutes: z.number().int().min(5).max(240).default(20),
});

export const RejectOrderSchema = z.object({
  reason: z.string().trim().min(2).max(200),
});

export const EditOrderItemsSchema = z.object({
  updates: z
    .array(
      z.object({
        orderItemId: z.string().uuid(),
        status: z.enum(['ACTIVE', 'UNAVAILABLE_REMOVED', 'QUANTITY_ADJUSTED']),
        quantity: z.number().int().min(0).max(99).optional(),
      }),
    )
    .min(1),
});

export const TransitionOrderStatusSchema = z.object({
  toStatus: z.enum(['READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'], {
    errorMap: () => ({
      message:
        'Use /accept or /reject for ACCEPTED/REJECTED transitions; /status supports READY, OUT_FOR_DELIVERY, DELIVERED, or CANCELLED',
    }),
  }),
  reason: z.string().trim().max(200).optional(),
});

const IsoDateYYYYMMDDSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const OwnerOrdersQuerySchema = z.object({
  status: OrderStatusSchema.optional(),
  date: IsoDateYYYYMMDDSchema.optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const MarkPaymentReceivedSchema = z.object({
  method: PaymentMethodSchema.optional(),
  amountPaise: z.number().int().positive().max(100_000_000).optional(),
});

export const OwnerDailySummaryQuerySchema = z.object({
  date: IsoDateYYYYMMDDSchema.optional(),
});

export const DeliveryHelperDeliverSchema = z.object({
  paymentReceived: z.boolean().default(false),
  paymentMethod: PaymentMethodSchema.optional(),
});

export const EscalationConfigSchema = z.object({
  stepsSec: z.tuple([
    z.number().int().min(0),
    z.number().int().positive(),
    z.number().int().positive(),
    z.number().int().positive(),
    z.number().int().positive(),
  ]),
});

export const UpdateFeatureFlagSchema = z.object({
  defaultValue: z.unknown().optional(),
  killSwitch: z.boolean().optional(),
  override: z
    .object({
      scopeType: z.enum(['CITY', 'STORE']),
      scopeId: z.string().min(1),
      value: z.unknown(),
    })
    .optional(),
  removeOverride: z
    .object({
      scopeType: z.enum(['CITY', 'STORE']),
      scopeId: z.string().min(1),
    })
    .optional(),
});
export type UpdateFeatureFlagInput = z.infer<typeof UpdateFeatureFlagSchema>;

export const JoinOrderRoomSchema = z.object({
  orderId: z.string().uuid(),
});
export type JoinOrderRoomInput = z.infer<typeof JoinOrderRoomSchema>;

// --- Ad Slot & Contextual Ad Event Schemas ---
export const AD_PAGE_TYPES = [
  'STORE_HOME',
  'CATEGORY',
  'SEARCH',
  'CART',
  'ORDER_CONFIRMED',
] as const;
export type AdPageType = (typeof AD_PAGE_TYPES)[number];
export const AdPageTypeSchema = z.enum(AD_PAGE_TYPES);

export const AD_EVENT_TYPES = [
  'IMPRESSION',
  'VIEWABLE',
  'CLICK',
  'ADD_TO_CART',
  'ATTRIBUTED_ORDER',
] as const;
export type AdEventType = (typeof AD_EVENT_TYPES)[number];
export const AdEventTypeSchema = z.enum(AD_EVENT_TYPES);

export const RecordAdEventSchema = z
  .object({
    slotKey: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Z0-9_]+$/, 'Slot key must contain uppercase letters, numbers, or underscores'),
    eventType: AdEventTypeSchema,
    campaignId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
export type RecordAdEventInput = z.infer<typeof RecordAdEventSchema>;

// --- Storefront Theme Palettes & Public Query Schemas ---
export interface StoreThemePalette {
  key: ThemePaletteKey;
  name: string;
  primaryHex: string;
  primaryForegroundHex: string;
  surfaceHex: string;
  accentHex: string;
}

export const STORE_THEME_PALETTES: Readonly<Record<ThemePaletteKey, StoreThemePalette>> = {
  emerald: {
    key: 'emerald',
    name: 'Emerald Kirana',
    primaryHex: '#047857',
    primaryForegroundHex: '#FFFFFF',
    surfaceHex: '#ECFDF5',
    accentHex: '#065F46',
  },
  saffron: {
    key: 'saffron',
    name: 'Saffron Spice',
    primaryHex: '#B45309',
    primaryForegroundHex: '#FFFFFF',
    surfaceHex: '#FFFBEB',
    accentHex: '#92400E',
  },
  indigo: {
    key: 'indigo',
    name: 'Indigo Market',
    primaryHex: '#3730A3',
    primaryForegroundHex: '#FFFFFF',
    surfaceHex: '#EEF2FF',
    accentHex: '#312E81',
  },
  terracotta: {
    key: 'terracotta',
    name: 'Terracotta Fresh',
    primaryHex: '#9A3412',
    primaryForegroundHex: '#FFFFFF',
    surfaceHex: '#FFF7ED',
    accentHex: '#7C2D12',
  },
  slate: {
    key: 'slate',
    name: 'Slate Classic',
    primaryHex: '#1E293B',
    primaryForegroundHex: '#FFFFFF',
    surfaceHex: '#F8FAFC',
    accentHex: '#0F172A',
  },
};

export function resolveThemePalette(key?: string | null): StoreThemePalette {
  if (key && Object.prototype.hasOwnProperty.call(STORE_THEME_PALETTES, key)) {
    return STORE_THEME_PALETTES[key as ThemePaletteKey];
  }
  return STORE_THEME_PALETTES.emerald;
}

export const StoresByPincodeQuerySchema = z.object({
  pincode: IndianPincodeSchema,
});
export type StoresByPincodeQuery = z.infer<typeof StoresByPincodeQuerySchema>;

export const StorefrontCatalogQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  categoryId: z.string().uuid().optional(),
  featured: z
    .enum(['true', 'false'])
    .transform((val) => val === 'true')
    .optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type StorefrontCatalogQuery = z.infer<typeof StorefrontCatalogQuerySchema>;

// --- Customer Addresses, Cart & Order Schemas ---
export type CartItemInput = z.infer<typeof CartItemInputSchema>;
export type UpsertCartInput = z.infer<typeof UpsertCartSchema>;
export type DeliveryAddressSnapshot = z.infer<typeof DeliveryAddressSnapshotSchema>;
export type PlaceOrderInput = z.infer<typeof PlaceOrderSchema>;

export const CreateCustomerAddressSchema = z.object({
  label: z.string().trim().min(1).max(40).default('Home'),
  addressLine: z.string().trim().min(4).max(240),
  landmark: z.string().trim().min(2).max(140),
  pincode: IndianPincodeSchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().default(false),
});
export type CreateCustomerAddressInput = z.infer<typeof CreateCustomerAddressSchema>;

export const CustomerOrdersQuerySchema = z.object({
  storeSlug: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CustomerOrdersQuery = z.infer<typeof CustomerOrdersQuerySchema>;

export const CancelOrderSchema = z.object({
  reason: z.string().trim().min(2).max(200).optional(),
});
export type CancelOrderInput = z.infer<typeof CancelOrderSchema>;

// --- Control Center Admin Schemas ---
export const AUDIT_ACTOR_TYPES = [
  'OWNER',
  'ADMIN',
  'OWNER_AGENT_ASSISTED',
  'SYSTEM',
] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];
export const AuditActorTypeSchema = z.enum(AUDIT_ACTOR_TYPES);

export const MASTER_PRODUCT_STATUSES = ['ACTIVE', 'MERGED', 'BLOCKED'] as const;
export type MasterProductStatus = (typeof MASTER_PRODUCT_STATUSES)[number];
export const MasterProductStatusSchema = z.enum(MASTER_PRODUCT_STATUSES);

export const PRODUCT_REVIEW_STATUSES = [
  'APPROVED',
  'PENDING_REVIEW',
  'REJECTED',
] as const;
export type ProductReviewStatus = (typeof PRODUCT_REVIEW_STATUSES)[number];
export const ProductReviewStatusSchema = z.enum(PRODUCT_REVIEW_STATUSES);

export const AdminStoresQuerySchema = z.object({
  status: StoreStatusSchema.optional(),
  city: z.string().trim().min(1).max(80).optional(),
  pincode: IndianPincodeSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminStoresQuery = z.infer<typeof AdminStoresQuerySchema>;

export const AdminUpdateStoreStatusSchema = z.object({
  status: StoreStatusSchema,
  reason: z.string().trim().min(2).max(240).optional(),
  vertical: StoreVerticalSchema.optional(),
});
export type AdminUpdateStoreStatusInput = z.infer<typeof AdminUpdateStoreStatusSchema>;

export const AdminMasterCatalogQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  categoryId: z.string().uuid().optional(),
  status: MasterProductStatusSchema.optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminMasterCatalogQuery = z.infer<typeof AdminMasterCatalogQuerySchema>;

export const AdminMasterProductImportItemSchema = z.object({
  categorySlug: z.string().trim().min(1).max(80),
  vertical: StoreVerticalSchema.default('GROCERY'),
  brand: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(2).max(160),
  nameKn: z.string().trim().min(1).max(160),
  synonyms: z.array(z.string().trim().min(1).max(80)).default([]),
  unitType: UnitTypeSchema.default('PACKED'),
  packSizeLabel: z.string().trim().min(1).max(60),
  mrpPaise: z.number().int().positive().max(100_000_000),
  netQuantityLabel: z.string().trim().min(1).max(60),
  countryOfOrigin: z.string().trim().min(2).max(80),
  barcodes: z.array(z.string().trim().min(4).max(40)).default([]),
  imageUrl: z.string().trim().max(500).optional(),
  manufacturer: z.string().trim().max(160).optional(),
  packer: z.string().trim().max(160).optional(),
  hsnCode: z.string().trim().max(20).optional(),
  gstRateBps: z.number().int().min(0).max(2800).optional(),
  fssaiCategory: z.string().trim().max(80).optional(),
  variantLabel: z.string().trim().max(80).optional(),
});
export type AdminMasterProductImportItem = z.infer<typeof AdminMasterProductImportItemSchema>;

export const AdminImportMasterCatalogSchema = z
  .object({
    csv: z.string().min(1).max(2_000_000).optional(),
    items: z.array(z.record(z.unknown())).min(1).max(1000).optional(),
  })
  .refine((data) => Boolean(data.csv) !== Boolean(data.items), {
    message: 'Provide either csv text or items array (not both)',
  });
export type AdminImportMasterCatalogInput = z.infer<typeof AdminImportMasterCatalogSchema>;

export const AdminUpdateMasterProductSchema = z.object({
  categoryId: z.string().uuid().optional(),
  brand: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(2).max(160).optional(),
  nameKn: z.string().trim().min(1).max(160).optional(),
  synonyms: z.array(z.string().trim().min(1).max(80)).optional(),
  unitType: UnitTypeSchema.optional(),
  packSizeLabel: z.string().trim().min(1).max(60).optional(),
  mrpPaise: z.number().int().positive().max(100_000_000).optional(),
  netQuantityLabel: z.string().trim().min(1).max(60).optional(),
  countryOfOrigin: z.string().trim().min(2).max(80).optional(),
  manufacturer: z.string().trim().max(160).nullable().optional(),
  packer: z.string().trim().max(160).nullable().optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  status: MasterProductStatusSchema.optional(),
});
export type AdminUpdateMasterProductInput = z.infer<typeof AdminUpdateMasterProductSchema>;

export const AdminCustomItemsQuerySchema = z.object({
  reviewStatus: ProductReviewStatusSchema.default('PENDING_REVIEW'),
  storeId: z.string().uuid().optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminCustomItemsQuery = z.infer<typeof AdminCustomItemsQuerySchema>;

export const AdminReviewCustomItemSchema = z.object({
  decision: z.enum(['APPROVE_STORE_ONLY', 'PROMOTE_TO_MASTER', 'REJECT']),
  reason: z.string().trim().min(2).max(240).optional(),
  brand: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(2).max(160).optional(),
  nameKn: z.string().trim().min(1).max(160).optional(),
  synonyms: z.array(z.string().trim().min(1).max(80)).optional(),
  packSizeLabel: z.string().trim().min(1).max(60).optional(),
  netQuantityLabel: z.string().trim().min(1).max(60).optional(),
  countryOfOrigin: z.string().trim().min(2).max(80).optional(),
});
export type AdminReviewCustomItemInput = z.infer<typeof AdminReviewCustomItemSchema>;

export const AdminOrdersMonitorQuerySchema = z.object({
  status: OrderStatusSchema.optional(),
  storeId: z.string().uuid().optional(),
  onlyStuck: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AdminOrdersMonitorQuery = z.infer<typeof AdminOrdersMonitorQuerySchema>;

export const AdminAuditLogsQuerySchema = z.object({
  storeId: z.string().uuid().optional(),
  actorType: AuditActorTypeSchema.optional(),
  action: z.string().trim().min(1).max(80).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminAuditLogsQuery = z.infer<typeof AdminAuditLogsQuerySchema>;
