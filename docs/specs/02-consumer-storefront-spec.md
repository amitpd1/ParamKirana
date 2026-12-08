# Spec 02: Consumer Web Storefront & Lean Control Center (Developer A)

*Owner: **Developer A (Consumer Stream)**. Surface: `apps/web` (Next.js App Router) + `apps/api/src/modules/{storefront,customer-auth,cart,customer-orders,admin,feature-flags,ad-slots}`.*

---

## 1. Product Goals & Non-Functional Targets

1. **Zero-install storefront:** Opens directly from `paramkirana.in/<store>` via WhatsApp link or counter QR code.
2. **Speed on 4G:** Largest Contentful Paint (LCP) **< 2.5 s** on a mid-range Android phone over 4G. Images served as WebP thumbnails with `next/image` or responsive `srcset` and explicit dimensions (zero CLS).
3. **No sign-up wall:** Customers browse, search and build a cart without logging in. Phone OTP happens only at checkout, and verified devices stay signed in for 30 days.
4. **Trust-first UI:** Store name, shop photo, address, phone number, FSSAI licence number, and clear copy: *"You pay the store directly (Cash or UPI)."*
5. **i18n & Indian Formatting:** All strings in `apps/web/src/messages/en.json` (and `kn.json` key parity). Money formatted with Indian digit grouping (`₹1,25,000`), timestamps in `Asia/Kolkata`.

---

## 2. Customer Web Storefront Routes (`apps/web/src/app/`)

### 2.1 Storefront Home (`/[store]`)
- **Server-Rendered (SSR/ISR):** Fetches store profile, categories, featured items, and ad-slot placeholders via `GET /api/v1/storefront/:slug`.
- **Dynamic Metadata & PWA:**
  - OpenGraph tags (`og:title`, `og:description`, `og:image`) dynamically show the kirana's name and logo/banner so WhatsApp link previews look like the store's own shop!
  - `<link rel="manifest" href="/[store]/manifest.webmanifest" />` served by a Route Handler returning that store's `name`, `short_name`, `start_url: "/<store>"`, `theme_color`, and `icons` so "Add to Home Screen" creates a branded icon for that kirana.
- **Store Header:** Store logo/photo, name, Open/Closed badge (computed in `Asia/Kolkata`), FSSAI badge, Call button (`tel:`), optional WhatsApp button (`wa.me/...` if configured), and **Delivery / Pickup mode switcher** showing delivery fee, minimum order, and free-delivery threshold up front.
- **Quick Reorder Banner:** If customer has a verified session with previous orders at this store, display a prominent one-tap **"Reorder your last order"** card at the top.
- **Category Grid & Search Bar:** Sticky search bar supporting English, Kannada, and Kanglish spellings (backed by PostgreSQL `pg_trgm` + `synonyms` array). Empty searches log a lightweight `no_results_search` analytics event (storeId + query only, no PII).
- **Product Cards:** Photo, name, pack size / net quantity (Legal Metrology compliance), MRP struck-through if store price < MRP, store price in ₹, and `+ Add` / `- 1 +` stepper. For `LOOSE_WEIGHT` / `LOOSE_VOLUME` items, tapping `+ Add` opens weight-step chips (e.g., `250 g`, `500 g`, `1 kg`) with calculated price.
- **Ad Slot Placeholders:** Named `<AdSlotContainer slotKey="STORE_HOME_TOP" />` reserving zero height when disabled (`ads_enabled = false`) and fixed height when house ads are active (no layout shift).

### 2.2 Cart & Checkout (`/[store]/checkout`)
- **Single-Store Invariant:** A cart belongs strictly to one `storeId`. Opening a different store keeps an independent store-scoped cart (stored in localStorage for guests, synced to API upon login).
- **Fulfillment Step (First-Class Pickup):**
  - **Pickup:** Shows store address + landmark, *"Pay at counter (Cash or UPI)"*, and zero delivery fee.
  - **Delivery:** Saved addresses or "Add Address" form: Pincode (validated against store's `deliveryPincodes` if configured), House/Flat/Street, Landmark (required — Indian addresses rely on landmarks), and optional **"Use current location"** button capturing browser `navigator.geolocation` lat/lng (no paid map tiles required in MVP!).
- **Payment Choice:** `Cash on Delivery / Pickup` or `UPI Direct to Store`. Explicitly states: *"No online payment required now. Pay the store directly via Cash or UPI."*
- **Checkout Authentication (Phone OTP + DPDP):**
  - If not signed in: enter 10-digit Indian mobile number, check 18+ age confirmation & privacy notice consent (`version: "1.0"`, link to English/Kannada notice), receive 6-digit OTP (auto-filled via WebOTP API where supported), verify -> sets httpOnly refresh cookie + access token (30-day device trust).
- **Place Order:** Calls `POST /api/v1/storefront/:slug/orders`. Redirects immediately to `/[store]/orders/[orderId]` without waiting for owner notification delivery.

### 2.3 Live Order Status Page (`/[store]/orders/[orderId]`)
- Subscribes to Socket.IO room `order:{orderId}` (with polling fallback every 15 s if WebSocket disconnects on weak 4G).
- Visual stepper: **Placed (Waiting for store) → Accepted (Ready in ~X min) → Ready → Out for delivery → Delivered** (or **Picked up**).
- If `status === 'PLACED'`: shows live waiting state + **"Cancel order"** button.
- If `status === 'DECLINED_TIMEOUT'` or `'REJECTED'`: shows clear reason and a **"Browse other stores near pincode X"** link (`/stores?pincode=...`).
- If the owner edits items while `ACCEPTED` (e.g., marks an item unavailable): displays a clear highlight banner showing removed/adjusted items and the updated total.
- **Pickup Code:** For pickup orders, displays the 4-digit `pickupCode` in large font once `READY`.
- **Direct UPI Payment Block:** If the store has a configured `upiId`, displays a rendered **UPI QR code** (generated client-side via open-source QR lib) AND an Android-friendly **"Pay via UPI App"** intent link (`upi://pay?pa=<upiId>&pn=<payee>&am=<rupees>&tn=<orderNumber>&cu=INR`), plus note *"Show confirmation to the store"*.
- **Store Contact:** Always shows **"Call store"** and (if store opted in) **"WhatsApp store"** (`wa.me`).

### 2.4 Pincode Store Chooser (`/stores`)
- Simple search by 6-digit Indian pincode (`GET /api/v1/stores/by-pincode?pincode=...`).
- Lists `LIVE` stores delivering to or located in that pincode with Open/Closed status, delivery/pickup badges, minimum order, and link to `/<store>`. No automatic routing — customer picks their store.

### 2.5 Customer Profile & DPDP Privacy Controls (`/[store]/account` or `/account`)
- View past orders & 1-tap **"Reorder"**.
- Manage saved addresses.
- **DPDP Export:** Button triggering `GET /api/v1/me/data-export` (downloads JSON of profile, addresses, consents, order history).
- **DPDP Delete:** Confirm dialog triggering `DELETE /api/v1/me/account` (anonymizes PII while preserving legally required anonymized accounting/order totals).

### 2.6 One-Tap Delivery Helper Link (`/d/[token]`)
- Minimal, ultra-lightweight mobile web page opened by a kirana's delivery helper from WhatsApp/SMS — **no login required** (token-scoped, expires in 24h).
- Displays: Order number, Store name, Customer name & delivery address + landmark, optional Google Maps/OpenStreetMap external deep-link if lat/lng exists, **Call Customer** button, item count & amount to collect (Cash / UPI QR), and a large **"Mark Delivered"** confirmation button (`POST /api/v1/delivery-link/:token/delivered`).

---

## 3. Lean Control Center v1 (`apps/web/src/app/admin`)

Built directly inside `apps/web` using Next.js App Router + Tailwind (no Refine framework in MVP). Protected by `ADMIN` JWT role + strict `AuditLog` recording.

1. **Stores Management (`/admin/stores`):**
   - Table of stores with filter by status (`DRAFT`, `PENDING_VERIFICATION`, `LIVE`, `SUSPENDED`), city, pincode.
   - Store detail view: check FSSAI number, shop photo, UPI payee name, approve to `LIVE`, or suspend with reason.
2. **Master Catalog Admin (`/admin/catalog`):**
   - Bulk CSV/JSON upload tool (`POST /api/v1/admin/master-catalog/import`) with validation report (flags missing Legal Metrology fields or restricted-item matches).
   - Search & edit master products (EN/KN names, synonyms, MRP, image, category).
   - Review queue for store-submitted custom items (Approve as store-only, Promote to Master Catalog, or Reject as restricted).
3. **Feature Flags & Kill Switches (`/admin/flags`):**
   - Manage global defaults and city/store overrides for:
     - `ai_assistant_enabled` (default `false` in MVP; global kill switch)
     - `ads_enabled` (default `false`)
     - `whatsapp_updates_enabled` (default `false`)
     - `order_escalation_config` (JSON timings: `60, 120, 180, 300` seconds)
   - Saving a flag invalidates Valkey cache and broadcasts `store.flags_updated` via Socket.IO.
4. **Read-Only Live Order Monitor (`/admin/orders`):**
   - Real-time table of today's orders across stores. Highlights unaccepted `PLACED` orders older than 2 minutes in red for ops follow-up.
5. **Audit Log Viewer (`/admin/audit`):**
   - Filterable log showing `ADMIN` actions and `OWNER_AGENT_ASSISTED` actions with before/after JSON diffs.

---

## 4. Consumer Stream Backend Responsibilities (`apps/api/src/modules/`)

- `storefront`: Public read queries (`withSystemContext` for slug lookup, then `withStoreContext(storeId)` for catalog). Full-text + `pg_trgm` search with synonym matching (`togari bele` -> `toor dal`).
- `customer-auth`: OTP generation/hashing, Valkey rate-limiting, `jose` JWT + 30-day refresh cookie, DPDP consent recording, data export & anonymization.
- `cart`: Single-store cart validation (checks store is `LIVE`, items are `inStock`, calculates `subtotalPaise` and `deliveryFeePaise`).
- `customer-orders`: Transactional order creation (`Order` + `OrderItem[]` + `OrderEvent(PLACED)`), emits `OrderPlacedEvent` & enqueues BullMQ job `order-alerts:start` (does NOT wait for FCM!). Customer cancel while `PLACED` only. Reorder availability diffing.
- `admin`, `feature-flags`, `ad-slots`: Layered flag resolver (Valkey cached, 30s TTL + explicit invalidation), master catalog bulk importer with restricted-item validation, ad slot registry.

---

## 5. Testing Requirements (Dev A)

- **Unit tests (Vitest):** Cart totals, delivery fee & free-delivery threshold math, Kanglish search query builder, layered feature-flag precedence (`store > city > global > killSwitch`), DPDP anonymization.
- **API Integration & Cross-Store Isolation tests:**
  - Store A's cart cannot accept Store B's product IDs.
  - Customer cannot cancel an order after `ACCEPTED`.
  - Non-admin JWT gets `403` on all `/api/v1/admin/*` routes.
- **Playwright E2E tests (`tests/e2e/`):**
  1. Browse `/<store>` -> search Kanglish term -> add packed + loose-weight item -> checkout with OTP (dev stub) -> verify order status page reaches `PLACED`.
  2. Simulate owner accept/edit/ready/delivered -> verify live status page updates & shows updated total and pickup code / UPI QR.
  3. Reorder last order flow.
  4. Admin approves a store and toggles a feature flag.
