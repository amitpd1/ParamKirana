# Developer A Tasks: Consumer Stream (Web Storefront, Consumer API & Lean Control Center)

*Prerequisite: Milestone 0 (`docs/tasks/00-shared-foundation-tasks.md`) complete.*
*Specs to read before every task: `AGENTS.md`, `docs/specs/00-architecture-and-boundaries.md`, `docs/specs/01-data-model-and-api-contract.md`, `docs/specs/02-consumer-storefront-spec.md`.*
*Owned paths: `apps/web/**`, `apps/api/src/modules/{storefront,customer-auth,cart,customer-orders,admin,feature-flags,ad-slots}/**`, `tests/e2e/**`.*

> **Independence Rule:** Never modify `apps/owner-app/` or Dev B's NestJS modules (`owner-*`, `alerts`, `agent-gateway`). Use `POST /api/v1/dev/simulate-owner-action` during local development to test live order status updates!

---

## Phase A1: Consumer Backend Modules (`apps/api`)

### A-01: Feature Flags & Ad-Slot Modules
- **Paths:** `apps/api/src/modules/feature-flags/`, `apps/api/src/modules/ad-slots/`
- **Requirements:**
  1. Implement layered flag resolution (`killSwitch > store override > city override > global default`) backed by PostgreSQL + Valkey cache (30 s TTL + explicit invalidation).
  2. Expose helper `FeatureFlagService.getEffectiveFlags(storeId, city)` (also used by Dev B via DI).
  3. Implement `AdSlotService` returning enabled slots for a store page (`houseOnly: true` default; returns empty list while `ads_enabled = false`) + contextual event ingestion endpoint (`POST /api/v1/storefront/:slug/ad-events` — no PII).
- **Tests:** Vitest unit & integration tests verifying precedence order (`store > city > global`), global kill switch override, Valkey cache invalidation, and `ads_enabled = false` returning no external ads.

### A-02: Public Storefront & Bilingual/Kanglish Search API
- **Paths:** `apps/api/src/modules/storefront/`
- **Requirements:**
  1. `GET /api/v1/stores/by-pincode?pincode=...` — returns `LIVE` stores delivering to or located in the pincode, sorted by open status & name.
  2. `GET /api/v1/storefront/:slug` — resolves store via `withSystemContext`, validates `status === 'LIVE'`, returns branded theme, hours, computed `isOpenNow` (`Asia/Kolkata`), delivery rules, FSSAI, UPI details, effective flags, and categories with item counts.
  3. `GET /api/v1/storefront/:slug/catalog` — runs inside `withStoreContext(store.id)` with cursor pagination, category filter, and PostgreSQL `pg_trgm` + `synonyms` search (must match `"togari bele"`, `"ತೊಗರಿ ಬೇಳೆ"`, and `"toor dal"` to the same item). Logs `no_results_search` metric (storeId + normalized term only) when 0 items match.
  4. `GET /api/v1/storefront/:slug/manifest` — returns per-store PWA manifest JSON.
- **Tests:** Integration tests for Kanglish synonym search, suspended/draft store returning `404`, and **cross-store RLS test** confirming Store A's catalog query never leaks Store B's products or prices.

### A-03: Customer Auth, Cart & Order Placement API
- **Paths:** `apps/api/src/modules/customer-auth/`, `apps/api/src/modules/cart/`, `apps/api/src/modules/customer-orders/`
- **Requirements:**
  1. Customer address CRUD (`GET/POST/DELETE /api/v1/customer/addresses`) + DPDP endpoints (`GET /api/v1/me/data-export`, `DELETE /api/v1/me/account`).
  2. `PUT /api/v1/storefront/:slug/cart` — validates all `storeProductId`s belong to `:slug` (`withStoreContext`), are `inStock`, validates loose-item weight steps, calculates `subtotalPaise`, `deliveryFeePaise` (respecting `freeDeliveryAbovePaise` and `PICKUP = 0`), and `minOrderPaise`.
  3. `POST /api/v1/storefront/:slug/orders` — requires authenticated customer (not blocked in `StoreCustomer`). In ONE transaction: re-verifies prices & stock, creates `Order` (`PLACED`), snapshots `OrderItem[]` & `addressSnapshotJson`, generates 4-digit `pickupCode` (for pickup), writes `OrderEvent(PLACED)`, updates `StoreCustomer.orderCount`. After commit: emits `OrderPlacedEvent` and enqueues BullMQ job `order-alerts:start` (must return immediately without waiting for notifications!).
  4. `GET /api/v1/customer/orders`, `GET /api/v1/customer/orders/:orderId` (includes formatted `upi://pay?...` intent URI when store has `upiId`), `POST /api/v1/customer/orders/:orderId/cancel` (atomic `WHERE status = 'PLACED'`), and `POST /api/v1/customer/orders/:orderId/reorder` (returns available items + diff of out-of-stock/price-changed items).
- **Tests:** Integration tests for order creation latency (no sync notification blocking), cross-store cart rejection, customer cancel succeeding on `PLACED` and failing `409` on `ACCEPTED`, reorder diff calculation, DPDP export/deletion, and cross-customer isolation (Customer A cannot read Customer B's order).

### A-04: Lean Control Center Admin API
- **Paths:** `apps/api/src/modules/admin/`
- **Requirements:**
  1. Guard all `/api/v1/admin/*` routes with `@Roles('ADMIN')` and write an `AuditLog` (`actorType: 'ADMIN'`) on every mutation.
  2. `GET /api/v1/admin/stores`, `PATCH /api/v1/admin/stores/:id/status` (blocks setting `LIVE` for food store if `fssaiNumber` is missing unless explicitly flagged as non-food).
  3. `POST /api/v1/admin/master-catalog/import` — CSV/JSON bulk upsert validating Legal Metrology fields (`mrpPaise`, `netQuantityLabel`, `countryOfOrigin`) and rejecting restricted items via `packages/shared/src/restricted-items.ts`.
  4. `GET/PATCH /api/v1/admin/master-catalog` + custom-item review queue endpoints.
  5. `GET/PUT /api/v1/admin/feature-flags/:key` — updates flag & broadcasts `store.flags_updated` via Socket.IO.
  6. `GET /api/v1/admin/orders/monitor` (read-only live orders, highlighting `PLACED > 2 min`) and `GET /api/v1/admin/audit-logs`.
- **Tests:** Role guard tests (`OWNER`/`CUSTOMER` get `403`), restricted-item CSV import rejection test, flag update invalidating cache and emitting Socket.IO event, audit log assertions.

---

## Phase A2: Customer Web Storefront PWA (`apps/web`)

### A-05: Web App Foundation, i18n & Dynamic Per-Store PWA Shell
- **Paths:** `apps/web/src/messages/en.json`, `apps/web/src/messages/kn.json`, `apps/web/src/lib/`, `apps/web/src/app/[store]/layout.tsx`, `apps/web/src/app/[store]/manifest.webmanifest/route.ts`
- **Requirements:**
  1. Set up i18n message loader (zero hardcoded user-facing strings!), INR/IST formatters from `packages/shared`, typed API client, and Socket.IO hook.
  2. Implement dynamic `generateMetadata` on `/[store]` for WhatsApp OpenGraph previews (store name, tagline, logo) and per-store dynamic `manifest.webmanifest` route.
  3. Apply safe high-contrast theme palette CSS variables from store's `themePaletteKey`.
- **Tests:** Unit tests for theme palette resolver & manifest route response; `pnpm --filter @paramkirana/web typecheck` passes.

### A-06: Storefront Browse, Kanglish Search, Loose Items & Cart UI
- **Paths:** `apps/web/src/app/[store]/page.tsx`, `apps/web/src/components/storefront/`
- **Requirements:**
  1. Mobile-first UI (48px+ touch targets, high contrast, fast SSR initial payload): Store header (name, photo, FSSAI, Open/Closed badge, Call & optional WhatsApp links, Delivery/Pickup switcher showing fee & min order).
  2. Sticky search bar with debounced Kanglish/synonym search, category pills, product cards showing Legal Metrology net quantity, MRP strike-through, Indian ₹ price, `+ Add` stepper, and weight-step selector modal for `LOOSE_WEIGHT`/`LOOSE_VOLUME` items.
  3. Store-scoped cart drawer/bar persisted in localStorage (isolated per `storeSlug`) + "Reorder your last order" banner for returning customers.
  4. Ad-slot placeholder component `<AdSlotContainer />` (renders nothing while `ads_enabled = false`, fixed height when active).
- **Tests:** Component unit tests for loose-weight price calculation and single-store cart isolation.

### A-07: Checkout, Phone OTP, Live Order Tracking & Account/DPDP Pages
- **Paths:** `apps/web/src/app/[store]/checkout/page.tsx`, `apps/web/src/app/[store]/orders/[orderId]/page.tsx`, `apps/web/src/app/stores/page.tsx`, `apps/web/src/app/account/page.tsx`, `apps/web/src/app/d/[token]/page.tsx`
- **Requirements:**
  1. Checkout flow: Fulfillment selector (Pickup first-class vs Delivery with pincode validation, required landmark, optional browser GPS capture), Cash / Direct UPI choice, inline Phone OTP modal with DPDP 18+ age gate & privacy consent checkbox, instant order placement redirect.
  2. Live Order Status page: Socket.IO subscription (+ 15s polling fallback), status stepper, item-edit diff banner (when owner removes an unavailable item), large 4-digit pickup code when `READY`, client-side rendered UPI QR code + Android `upi://pay` intent link, Cancel button (only while `PLACED`), and alternative stores link on `REJECTED` / `DECLINED_TIMEOUT`.
  3. Pincode Store Chooser (`/stores`): enter 6-digit pincode -> list `LIVE` stores -> navigate to `/<store>`.
  4. Customer Account (`/account`): order history + 1-tap Reorder, saved addresses, DPDP Data Export (JSON download) and Account Deletion flow.
  5. **1-Tap Delivery Helper Page (`/d/[token]`):** Lightweight no-login mobile page calling `GET/POST /api/v1/delivery-link/:token` showing address, landmark, Call Customer link, amount to collect, and **"Mark Delivered"** button.
- **Tests:** Unit tests for UPI intent URI formatting and status stepper states.

---

## Phase A3: Lean Control Center UI & E2E Suite

### A-08: Lean Control Center v1 UI (`/admin`)
- **Paths:** `apps/web/src/app/admin/**`
- **Requirements:**
  1. Admin phone-OTP login gate redirecting non-admin users.
  2. `/admin/stores`: list, filter, verify FSSAI/details, Approve (`LIVE`) / Suspend store.
  3. `/admin/catalog`: master catalog search/edit, CSV bulk import uploader with row-level error report, custom-item review queue.
  4. `/admin/flags`: toggle `ai_assistant_enabled`, `ads_enabled`, `whatsapp_updates_enabled`, edit `order_escalation_config`, and add city/store overrides.
  5. `/admin/orders`: read-only live order monitor highlighting stuck `PLACED > 2 min` orders.
  6. `/admin/audit`: filterable table showing `ADMIN` and `OWNER_AGENT_ASSISTED` actions with before/after JSON diff viewer.
- **Tests:** `pnpm lint && pnpm typecheck` passes cleanly.

### A-09: Consumer & Admin Playwright E2E Test Suite
- **Paths:** `tests/e2e/`
- **Requirements:**
  1. E2E Flow 1: Open `/ravi-stores` -> search `"togari bele"` -> add packed item + 500 g loose item -> checkout via OTP (using dev OTP endpoint) -> land on `/ravi-stores/orders/:id` in `PLACED`.
  2. E2E Flow 2: Use `POST /api/v1/dev/simulate-owner-action` to Accept -> Remove 1 unavailable item (assert live updated total banner) -> Mark Ready (assert pickup code / UPI QR) -> Mark Delivered.
  3. E2E Flow 3: Verify Reorder last order, Pincode chooser (`/stores`), Delivery Helper link (`/d/:token`), and DPDP export.
  4. E2E Flow 4: Admin logs into `/admin`, toggles a feature flag, approves a store, and views the audit log.
  5. Performance check: verify storefront initial load bundle & zero console errors.
- **Acceptance Criteria:** `pnpm test:e2e` passes 100% locally and in CI!
