# Spec 01: Core Data Model, Order State Machine & API Contract

*Shared Contract between Developer A (Consumer Stream) and Developer B (Owner Stream). Changes after Milestone 0 require agreement from both streams and an OpenAPI rebuild.*

---

## 1. Core Data Model (`packages/db/prisma/schema.prisma`)

All timestamps are stored in **UTC** (`DateTime @default(now()) @db.Timestamptz`). Money is stored as **integer paise** (`Int`, e.g., ₹28.50 = `2850`) to eliminate floating-point rounding errors.

### 1.1 Platform & Identity Entities (Global Scope)

| Model | Key Columns & Constraints | Notes |
|---|---|---|
| `User` | `id (UUID)`, `phone (String @unique, E.164 +91...)`, `name?`, `role (CUSTOMER \| OWNER \| STAFF \| ADMIN)`, `isAgeVerified18Plus (Boolean)`, `createdAt`, `deletedAt?` | Single phone identity across roles; soft-deleted/anonymized on DPDP erasure. |
| `OtpChallenge` | `id`, `phone`, `codeHash`, `purpose (LOGIN \| CHECKOUT)`, `attempts (Int @default(0))`, `expiresAt`, `consumedAt?`, `ipHash` | Expire in 5 min; hashed only. |
| `RefreshSession` | `id`, `userId`, `deviceId`, `tokenHash`, `fcmToken?`, `platform (WEB \| ANDROID \| IOS)`, `expiresAt`, `revokedAt?` | 30-day device trust + FCM push routing. |
| `ConsentRecord` | `id`, `userId`, `storeId?`, `purpose (PRIVACY_POLICY \| STORE_TERMS \| WHATSAPP_UPDATES \| AI_ASSISTANT)`, `version (String)`, `language (en \| kn)`, `granted (Boolean)`, `recordedAt` | Mandatory DPDP compliance trail. |
| `MasterCategory` | `id`, `slug (@unique)`, `nameEn`, `nameKn`, `iconUrl`, `sortOrder`, `isRestricted (Boolean @default(false))` | `isRestricted = true` hard-blocked globally. |
| `MasterProduct` | `id`, `categoryId`, `vertical (StoreVertical @default(GROCERY))`, `brand`, `nameEn`, `nameKn`, `synonyms (String[])`, `unitType (PACKED \| LOOSE_WEIGHT \| LOOSE_VOLUME \| PIECE \| VARIANT)`, `variantGroupId?`, `variantLabel?` (e.g. "1 kg", "Size M - Blue"), `attributesJson? (Json)` (flexible key-values for non-grocery verticals like size, color, warranty, dimensions), `packSizeLabel`, `mrpPaise (Int)`, `barcodes (String[])`, `imageUrl`, `gstRateBps?`, `hsnCode?`, `fssaiCategory?`, `manufacturer?`, `packer?`, `countryOfOrigin @default("India")`, `netQuantityLabel`, `isRestricted (Boolean @default(false))`, `status (ACTIVE \| MERGED \| BLOCKED)` | Carries mandatory Legal Metrology pre-pack declarations + bilingual search fields, while `vertical`, `variantGroupId`, and `attributesJson` allow expanding seamlessly beyond groceries (bakery, hardware, stationery, apparel, etc.) without a schema rewrite. Indexed with GIN `pg_trgm` on `nameEn`, `nameKn`, `synonyms`. |
| `FeatureFlag` | `id`, `key (@unique)`, `description`, `defaultValue (Json)`, `killSwitch (Boolean @default(false))`, `updatedAt` | Includes `ai_assistant_enabled` (`defaultValue: false`), `ads_enabled` (`false`), `whatsapp_updates_enabled` (`false`), `order_escalation_config`. |
| `FeatureFlagOverride` | `id`, `flagId`, `scopeType (CITY \| STORE)`, `scopeId (String)`, `value (Json)` | Layered resolution: `global default -> city -> store`. |
| `AdSlot` | `id`, `slotKey (@unique)`, `pageType (STORE_HOME \| CATEGORY \| SEARCH \| CART \| ORDER_CONFIRMED)`, `maxPerPage`, `houseOnly (Boolean @default(true))`, `enabled (Boolean @default(false))` | Ad-ready placeholder table; external ads off in MVP. |
| `AdEvent` | `id`, `storeId`, `slotKey`, `campaignId?`, `eventType (IMPRESSION \| VIEWABLE \| CLICK \| ADD_TO_CART \| ATTRIBUTED_ORDER)`, `createdAt` | Contextual only; no personal profiling. |

### 1.2 Store & Tenant-Scoped Entities (RLS Enforced on `store_id`)

| Model | Key Columns & Constraints | Notes |
|---|---|---|
| `Store` | `id (UUID)`, `slug (@unique)`, `customDomain? (@unique)`, `vertical (StoreVertical @default(GROCERY))`, `name`, `tagline?`, `logoUrl?`, `bannerUrl?`, `themePaletteKey (@default("emerald"))`, `ownerUserId`, `phone`, `whatsappNumber?`, `whatsappOptIn (Boolean @default(false))`, `addressLine`, `landmark?`, `city`, `pincode`, `lat?`, `lng?`, `fssaiNumber?`, `upiId?`, `upiPayeeName?`, `status (DRAFT \| PENDING_VERIFICATION \| LIVE \| SUSPENDED)`, `isOpenNow (Boolean @default(true))`, `hoursJson`, `supportsPickup (Boolean @default(true))`, `supportsDelivery (Boolean @default(true))`, `deliveryPincodes (String[])`, `minOrderPaise (Int @default(0))`, `deliveryFeePaise (Int @default(0))`, `freeDeliveryAbovePaise?`, `defaultLanguage (en \| kn)`, `createdAt` | `fssaiNumber` is enforced by `vertical` policy (mandatory for food/grocery verticals, not required for non-food verticals like stationery or hardware). `lat`/`lng` also enables future PostGIS radius queries for nearby associate routing. |
| `StoreAssociation` *(Phase 3+)* | `id`, `storeId`, `associateStoreId`, `priorityOrder (Int)`, `status (ACTIVE \| PAUSED)`, `referralShareBps? (Int)`, `createdAt` | Future opt-in partner network between nearby stores for out-of-stock or unaccepted order spillover routing. Table can be added in Phase 3 or kept empty in MVP. |
| `StoreProduct` | `id`, `storeId`, `masterProductId?` (null only for custom items), `customNameEn?`, `customNameKn?`, `customImageUrl?`, `categoryId`, `pricePaise (Int)`, `mrpPaise (Int)`, `unitType`, `weightStepsGrams (Int[])` (e.g. `[250, 500, 1000]` for loose items), `attributesJson? (Json)` (optional vertical-specific specs), `inStock (Boolean @default(true))`, `isFeatured (Boolean @default(false))`, `reviewStatus (APPROVED \| PENDING_REVIEW \| REJECTED)`, `updatedAt` | Unique constraint on `(storeId, masterProductId)` when `masterProductId` is non-null. |
| `CustomerAddress` | `id`, `userId`, `label` ("Home", "Work"), `addressLine`, `landmark`, `pincode`, `lat?`, `lng?`, `isDefault` | Global to user; copied as immutable snapshot onto `Order`. |
| `StoreCustomer` | `id`, `storeId`, `userId`, `isBlocked (Boolean @default(false))`, `orderCount (Int @default(0))`, `lastOrderAt?` | Per-store customer relationship & abuse blocking. |
| `Cart` / `CartItem` | `Cart(id, storeId, userId?, sessionToken?, fulfillmentType, updatedAt)` / `CartItem(id, cartId, storeId, storeProductId, quantity, selectedWeightGrams?)` | Enforces rule: one cart = one store. |
| `Order` | `id`, `orderNumber (String, e.g. PK-20261208-0042)`, `storeId`, `originStoreId? (UUID)` (tracks original referring store when routed to an associate store), `parentOrderId? (UUID)` (links split or rerouted child orders), `routingMode (DIRECT \| ASSOCIATE_FALLBACK \| SPLIT_FULFILLMENT @default(DIRECT))`, `customerUserId`, `status (OrderStatus)`, `fulfillmentType (DELIVERY \| PICKUP)`, `paymentMethod (CASH \| UPI_DIRECT)`, `paymentStatus (PENDING \| RECEIVED)`, `subtotalPaise`, `deliveryFeePaise`, `totalPaise`, `addressSnapshotJson?`, `pickupCode? (4-digit)`, `estimatedReadyMinutes?`, `customerNote?`, `deliveryHelperTokenHash?`, `placedAt`, `acceptedAt?`, `completedAt?` | Never deleted. Edited items recalculate `subtotalPaise` and `totalPaise` transactionally. `originStoreId` & `parentOrderId` stay `null` in MVP (`routingMode = DIRECT`) and unlock associate-store spillover routing later with zero migration pain. |
| `OrderItem` | `id`, `orderId`, `storeId`, `storeProductId`, `nameSnapshotEn`, `nameSnapshotKn?`, `unitPricePaise`, `quantity`, `weightGrams?`, `lineTotalPaise`, `status (ACTIVE \| UNAVAILABLE_REMOVED \| QUANTITY_ADJUSTED)` | Snapshots preserve historical order accuracy even if store prices change later. |
| `OrderEvent` | `id`, `orderId`, `storeId`, `fromStatus?`, `toStatus`, `actorUserId?`, `actorType (CUSTOMER \| OWNER \| STAFF \| SYSTEM \| DELIVERY_HELPER)`, `reason?`, `metadataJson?`, `createdAt` | Written in the **same DB transaction** as every `Order.status` change. |
| `PaymentRecord` | `id`, `orderId`, `storeId`, `method (CASH \| UPI_DIRECT)`, `amountPaise`, `status (PENDING \| CONFIRMED_BY_OWNER)`, `confirmedByUserId?`, `confirmedAt?` | MVP records owner confirmation only; platform never holds funds. |
| `MessageLog` | `id`, `storeId`, `orderId?`, `channel (FCM \| SMS \| WHATSAPP \| VOICE_CALL)`, `templateKey`, `recipientMasked`, `status (QUEUED \| SENT \| FAILED)`, `providerMessageId?`, `createdAt` | Never stores raw phone numbers or OTPs. |
| `AuditLog` | `id`, `storeId?`, `actorUserId`, `actorType (OWNER \| ADMIN \| OWNER_AGENT_ASSISTED \| SYSTEM)`, `action` (e.g. `UPDATE_ITEM_PRICE`, `STORE_SUSPEND`), `toolName?`, `agentActionId? (@unique)`, `entityType`, `entityId`, `beforeJson?`, `afterJson?`, `createdAt` | Covers both Control Center actions and AI-assisted owner tool executions with idempotency. |

---

## 2. Canonical Order State Machine (`packages/shared/src/order-state.ts`)

```text
                ┌───────────────> CANCELLED (by Customer while PLACED, or Owner)
                │
  PLACED ───────┼───────────────> REJECTED (by Owner with reason)
    │           │
    │           └───────────────> DECLINED_TIMEOUT (by System escalation at 5 min)
    │
    ▼ (Atomic WHERE status = 'PLACED')
  ACCEPTED ─────┬───────────────> CANCELLED (by Owner with reason)
    │           └─ (Items editable while ACCEPTED -> recalculates total & notifies customer)
    ▼
  READY ────────┬───────────────> DELIVERED (if PICKUP -> picked up by customer)
    │
    ▼ (if DELIVERY)
  OUT_FOR_DELIVERY ─────────────> DELIVERED (by Owner or Delivery Helper link)
```

### Strict Rules
1. Allowed transitions live ONLY in `packages/shared/src/order-state.ts`: `canTransition(from, to, actorRole, fulfillmentType)`.
2. Every transition writes an `OrderEvent` in the same Prisma transaction.
3. Accepting an order uses an atomic conditional update:
   `UPDATE orders SET status = 'ACCEPTED', accepted_at = NOW() WHERE id = $1 AND store_id = $2 AND status = 'PLACED'`.
   If `affectedRows === 0`, return `409 Conflict` (`ORDER_ALREADY_HANDLED`).
4. Editing items is allowed ONLY while `status === 'ACCEPTED'`. Removing an unavailable item recalculates totals and triggers an `OrderUpdatedEvent` to notify the customer.
5. Terminal states: `DELIVERED`, `REJECTED`, `DECLINED_TIMEOUT`, `CANCELLED` — no further transitions permitted.

---

## 3. REST API Contract (`/api/v1`)

All responses use standard JSON envelopes and HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `422`, `429`). NestJS exports `/api/docs-json` -> `packages/shared/openapi.json`.

### 3.1 Auth & Consent (Shared / Dev A & Dev B)
- `POST /api/v1/auth/otp/request` — Request OTP (`phone`, `purpose`, `roleHint`). Rate-limited.
- `POST /api/v1/auth/otp/verify` — Verify OTP (`phone`, `code`, `deviceId`, `platform`, `consentVersion`, `isAge18Plus`). Returns `{ accessToken, refreshToken, user }`.
- `POST /api/v1/auth/refresh` — Rotate refresh token.
- `POST /api/v1/auth/logout` — Revoke device session & clear FCM token.
- `GET /api/v1/me/data-export` — DPDP personal data export (JSON).
- `DELETE /api/v1/me/account` — DPDP account deletion/anonymization request.

### 3.2 Consumer Endpoints (Owned by Dev A)
- `GET /api/v1/stores/by-pincode?pincode=560001` — List `LIVE` stores delivering to or located in pincode.
- `GET /api/v1/storefront/:slug` — Resolve store profile, theme, hours, delivery rules, FSSAI, UPI info, feature flags, house ad slots.
- `GET /api/v1/storefront/:slug/catalog?q=&categoryId=&cursor=&limit=` — Paginated in-stock store products with EN/KN/Kanglish `pg_trgm` + synonym search.
- `GET /api/v1/storefront/:slug/manifest` — Store-specific PWA manifest metadata.
- `PUT /api/v1/storefront/:slug/cart` — Upsert/validate cart items and compute totals (single-store invariant).
- `POST /api/v1/storefront/:slug/orders` — Place order (`PLACED`), snapshot items & address, emit `OrderPlacedEvent`.
- `GET /api/v1/customer/orders` — Customer's order history (supports `?storeSlug=` filter for "Reorder last order").
- `GET /api/v1/customer/orders/:orderId` — Order details, current status, timeline (`OrderEvent[]`), UPI intent URI (`upi://pay?pa=...&am=...&tn=...`).
- `POST /api/v1/customer/orders/:orderId/cancel` — Customer cancel (allowed ONLY when `status === 'PLACED'`).
- `POST /api/v1/customer/orders/:orderId/reorder` — Populate cart with currently available items from a past order (flags any out-of-stock or price-changed items).

### 3.3 Owner Endpoints (Owned by Dev B)
- `POST /api/v1/owner/device-token` — Register/update FCM push token + device metadata (RAM MB, OS version, ABI for AI tiering).
- `POST /api/v1/owner/stores` — Create store during 5-step onboarding wizard.
- `GET /api/v1/owner/store` — Get current owner's store profile, online status, daily summary KPIs, and effective feature flags (including `ai_assistant_enabled`).
- `PATCH /api/v1/owner/store` — Update hours, delivery rules, open/closed toggle, UPI ID, FSSAI, photo, tagline.
- `GET /api/v1/owner/master-catalog?categoryId=&q=&cursor=` — Browse master products for pick-and-price onboarding.
- `POST /api/v1/owner/catalog/bulk-add` — Pick-and-price onboarding (add selected master products at MRP or % discount).
- `GET /api/v1/owner/catalog/items?q=&categoryId=&inStock=` — List store's products (supports `updatedSince` for Drift offline sync!).
- `PATCH /api/v1/owner/catalog/items/:storeProductId` — Quick edit price, toggle `inStock`, adjust loose-item weight steps.
- `POST /api/v1/owner/catalog/custom-item` — Create custom item (enforces restricted-item blocklist; queued for master catalog review).
- `POST /api/v1/owner/catalog/upload-image` — Multipart upload -> Sharp WebP -> `StorageProvider`.
- `GET /api/v1/owner/orders?status=&date=` — Order inbox list.
- `GET /api/v1/owner/orders/:orderId` — Full order detail.
- `POST /api/v1/owner/orders/:orderId/accept` — Atomic accept (`WHERE status = 'PLACED'`) + `estimatedReadyMinutes`. Cancels remaining BullMQ escalation jobs.
- `POST /api/v1/owner/orders/:orderId/reject` — Reject with reason code. Cancels remaining escalation jobs.
- `PATCH /api/v1/owner/orders/:orderId/items` — Mark item unavailable or reduce quantity while `ACCEPTED`; recalculates totals & emits customer update.
- `POST /api/v1/owner/orders/:orderId/status` — Transition to `READY`, `OUT_FOR_DELIVERY`, `DELIVERED`, or `CANCELLED`. When `OUT_FOR_DELIVERY`, optionally returns signed 1-tap Delivery Helper link (`/d/:token`).
- `POST /api/v1/owner/orders/:orderId/payment-received` — Record owner confirmation of Cash or UPI payment.
- `GET /api/v1/owner/summary/daily?date=YYYY-MM-DD` — Today's order count, accepted/rejected counts, gross sales (paise), pending payments.

### 3.4 Delivery Helper Endpoint (Shared Contract — UI by Dev A, Token issued by Dev B)
- `GET /api/v1/delivery-link/:token` — Public token-scoped read of delivery address, landmark, masked/call link, items summary, amount to collect (expires 24h after `OUT_FOR_DELIVERY`).
- `POST /api/v1/delivery-link/:token/delivered` — Marks order `DELIVERED` (and optionally `paymentReceived: true`), invalidates token.

### 3.5 AI Agent Tool Execution Gateway (Owned by Dev B — Feature Flagged OFF in MVP)
- `GET /api/v1/owner/agent/config` — Returns `{ enabled, allowedTools, policyBounds, modelManifestUrl? }`. Returns `enabled: false` when `ai_assistant_enabled` flag is off.
- `POST /api/v1/owner/agent/execute` — Executes a **human-confirmed** tool call `{ agentActionId, toolName, arguments, confirmedByOwner: true, highRiskOverride?: boolean }`. Rejected with `403 FEATURE_DISABLED` when `ai_assistant_enabled` is off. Full spec in `docs/specs/04-ai-native-on-device-agent-spec.md`.

### 3.6 Control Center Admin Endpoints (Owned by Dev A — `ADMIN` role only)
- `GET /api/v1/admin/stores` & `PATCH /api/v1/admin/stores/:id/status` — Verify FSSAI/details, approve (`LIVE`), or suspend.
- `POST /api/v1/admin/master-catalog/import` — Bulk CSV/JSON master product importer (validates Legal Metrology & restricted blocklist).
- `GET /api/v1/admin/master-catalog` & `PATCH /api/v1/admin/master-catalog/:id` — Edit master products / approve custom-item promotions.
- `GET /api/v1/admin/feature-flags` & `PUT /api/v1/admin/feature-flags/:key` — Manage global/city/store flags and kill switches (including `ai_assistant_enabled`).
- `GET /api/v1/admin/orders/monitor` — Read-only live order monitor highlighting stuck `PLACED` orders (>2 min).
- `GET /api/v1/admin/audit-logs` — Searchable audit log viewer (filterable by `storeId`, `actorType`, `action`).

---

## 4. Realtime Socket.IO Contract

- **Namespace:** `/realtime`
- **Auth:** JWT in `handshake.auth.token` (or signed order tracking token for customer order page).
- **Rooms:**
  - `store:{storeId}` — Owner app subscribes here while online.
  - `order:{orderId}` — Customer status page subscribes here.
- **Events:**
  - `order.placed` → sent to `store:{storeId}` `{ orderId, orderNumber, totalPaise, itemCount, fulfillmentType, placedAt }`
  - `order.status_changed` → sent to `order:{orderId}` and `store:{storeId}` `{ orderId, status, previousStatus, totalPaise, estimatedReadyMinutes?, updatedAt }`
  - `order.items_updated` → sent to `order:{orderId}` `{ orderId, removedItems, adjustedItems, newTotalPaise }`
  - `store.flags_updated` → sent to `store:{storeId}` `{ flags }` (enables instant kill-switch propagation, including `ai_assistant_enabled`).

*Remember: Socket.IO is a live-UI enhancement only. FCM + BullMQ escalation is the guaranteed delivery path for new orders.*
