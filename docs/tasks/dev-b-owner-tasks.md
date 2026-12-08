# Developer B Tasks: Owner Stream (Flutter Owner App, Owner API, Alerts & AI-Native Shell)

*Prerequisite: Milestone 0 (`docs/tasks/00-shared-foundation-tasks.md`) complete.*
*Specs to read before every task: `AGENTS.md`, `docs/specs/00-architecture-and-boundaries.md`, `docs/specs/01-data-model-and-api-contract.md`, `docs/specs/03-owner-app-and-alerts-spec.md`, `docs/specs/04-ai-native-on-device-agent-spec.md`.*
*Owned paths: `apps/owner-app/**`, `apps/api/src/modules/{owner-auth,stores,owner-catalog,owner-orders,alerts,agent-gateway}/**`.*

> **Independence Rule:** Never modify `apps/web/` or Dev A's NestJS modules (`storefront`, `customer-*`, `cart`, `admin`). Use `POST /api/v1/dev/simulate-customer-order` during local development to trigger real incoming orders, FCM alerts, and escalation steps without running the web storefront!

---

## Phase B1: Owner, Alerts & AI-Gateway Backend Modules (`apps/api`)

### B-01: Owner Auth, Device Registration & Store Setup API
- **Paths:** `apps/api/src/modules/owner-auth/`, `apps/api/src/modules/stores/`
- **Requirements:**
  1. `POST /api/v1/owner/device-token`: upsert owner's FCM push token + device metadata (`ramMb`, `androidApiLevel`, `abi`, `manufacturer`).
  2. `POST /api/v1/owner/stores`: guided setup store creation with auto-slug generator (`slugify + collision suffix`), default hours, delivery rules, UPI ID, FSSAI number, sets status to `PENDING_VERIFICATION` (or `LIVE` if dev/auto-approve flag enabled).
  3. `GET/PATCH /api/v1/owner/store`: strictly scoped via `withStoreContext(ownerStoreId)`; returns store profile, effective feature flags (via `FeatureFlagService`), and today's summary KPIs.
  4. `POST /api/v1/owner/catalog/upload-image`: multipart upload -> `StorageProvider` (Sharp WebP 200px/600px + EXIF strip).
- **Tests:** Integration tests for slug uniqueness, store update, and **cross-store RLS test** verifying Owner A's JWT cannot read or modify Store B.

### B-02: Owner Catalog API (Pick-and-Price, Loose Items, Restricted Blocklist)
- **Paths:** `apps/api/src/modules/owner-catalog/`
- **Requirements:**
  1. `GET /api/v1/owner/master-catalog`: browse/search master products by category/query for onboarding and item addition.
  2. `POST /api/v1/owner/catalog/bulk-add`: pick-and-price onboarding — adds selected master products at MRP or flat % discount in a single transaction inside `withStoreContext`.
  3. `GET /api/v1/owner/catalog/items?updatedSince=...`: delta-sync friendly endpoint for Drift SQLite offline cache.
  4. `PATCH /api/v1/owner/catalog/items/:storeProductId`: quick price edit (returns warning flag if `pricePaise > mrpPaise`, rejects `<= 0`), stock toggle, loose-item weight steps.
  5. `POST /api/v1/owner/catalog/custom-item`: runs `assertNotRestrictedItem` from `packages/shared` (hard-blocks tobacco, cigarettes, vapes, nicotine, alcohol, medicines with `422 RESTRICTED_ITEM_BLOCKED`); saves valid custom items as `PENDING_REVIEW`.
- **Tests:** Unit & integration tests for bulk-add discount math, delta sync `updatedSince`, restricted-item rejection (tobacco/alcohol/medicine), and cross-store RLS isolation.

### B-03: Owner Orders API (Atomic Accept, Edit, Status Flow, Delivery Link)
- **Paths:** `apps/api/src/modules/owner-orders/`
- **Requirements:**
  1. `GET /api/v1/owner/orders` & `GET /api/v1/owner/orders/:orderId` (inside `withStoreContext`).
  2. `POST /api/v1/owner/orders/:orderId/accept`: **atomic conditional update** (`WHERE id = $1 AND store_id = $2 AND status = 'PLACED'`). Writes `OrderEvent(ACCEPTED)` in same transaction, cancels pending BullMQ escalation jobs, sends `CANCEL_ALARM` FCM, emits `OrderStatusChangedEvent` (`order.status_changed` via Socket.IO). Returns `409 ORDER_ALREADY_HANDLED` if already handled.
  3. `POST /api/v1/owner/orders/:orderId/reject`: transitions `PLACED -> REJECTED` with reason, cancels escalation jobs & alarm, emits event.
  4. `PATCH /api/v1/owner/orders/:orderId/items`: allowed ONLY while `ACCEPTED`. Marks item `UNAVAILABLE_REMOVED` or reduces quantity, recalculates `subtotalPaise` / `deliveryFeePaise` / `totalPaise` in same transaction, writes `OrderEvent`, emits `OrderItemsUpdatedEvent`.
  5. `POST /api/v1/owner/orders/:orderId/status`: validates transition via `packages/shared/src/order-state.ts` (`READY`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`). When moving to `OUT_FOR_DELIVERY`, generates a signed 24h Delivery Helper token (`/d/<token>`) and stores its hash on `Order`.
  6. Implement public token-scoped Delivery Helper API (`GET/POST /api/v1/delivery-link/:token`) + `POST /api/v1/owner/orders/:orderId/payment-received` + `GET /api/v1/owner/summary/daily`.
- **Tests:**
  - **Concurrency race test:** `Promise.all([accept(), accept()])` -> 1 succeeds (`200`), 1 fails (`409`).
  - Full state machine transition tests + item edit total recalculation + delivery link expiry & single-use invalidation + cross-store RLS isolation.

### B-04: Order Alert & Escalation Ladder Engine (BullMQ + Valkey)
- **Paths:** `apps/api/src/modules/alerts/`
- **Requirements:**
  1. Subscribe to `OrderPlacedEvent` / BullMQ queue `order-alerts`. Read timings dynamically from `FeatureFlag("order_escalation_config")` (default `[0, 60, 120, 180, 300]` seconds — never hardcode timings!).
  2. **Step 0 (0 s):** Dispatch high-priority **data-only** FCM payload (`{ type: "NEW_ORDER", orderId, orderNumber, totalPaise, storeId }`) to all active owner/staff device tokens + emit Socket.IO `order.placed`. Record `MessageLog` with masked recipient.
  3. **Step 1 (60 s):** Re-check DB `status === 'PLACED'`. If yes, send repeat high-priority FCM (`escalationStep: 1`).
  4. **Step 2 (2 min):** Re-check `PLACED`. If store opted in to WhatsApp, send via `WhatsAppProvider`; else send SMS nudge via `SmsProvider`.
  5. **Step 3 (3 min):** Re-check `PLACED`. Trigger automated phone call via `VoiceCallProvider`.
  6. **Step 4 (5 min):** Atomic SQL conditional update `WHERE status = 'PLACED'` -> `DECLINED_TIMEOUT`, write `OrderEvent(SYSTEM)`, send `CANCEL_ALARM` FCM, emit `order.status_changed`.
  7. Expose `cancelEscalation(orderId)` called immediately by `owner-orders` on accept/reject.
- **Tests:** Automated BullMQ worker test verifying full 5-step timeline, `DECLINED_TIMEOUT` at 5 min, and verifying that accepting at 90 s cleanly skips steps 2, 3, and 4 with zero extra messages sent.

### B-05: Server-Side AI Agent Tool Gateway & Policy Engine (Feature-Flagged OFF)
- **Paths:** `apps/api/src/modules/agent-gateway/`
- **Requirements (per Spec 04 Section 5):**
  1. `GET /api/v1/owner/agent/config`: checks `ai_assistant_enabled` flag for store/city/global. Returns `{ enabled: false }` in MVP; when enabled returns allowlisted tool list & policy bounds.
  2. `POST /api/v1/owner/agent/execute`:
     - Immediately returns `403 FEATURE_DISABLED` if `ai_assistant_enabled` is `false`.
     - Validates JWT + `withStoreContext(storeId)` (zero privilege escalation).
     - Validates `toolName` against allowlist & `arguments` via Zod schemas in `packages/shared/src/agent-tools.ts`. Hard-rejects any forbidden action (UPI, auth, delete store, live orders, PII export).
     - Requires `confirmedByOwner === true` and unique `agentActionId` (idempotency check via `AuditLog.agentActionId`).
     - Enforces **Policy Guardrails**: price > 0, price <= MRP, >50% single-item delta requires `highRiskOverride: true`, bulk blast radius <= 20 items, restricted-item blocklist, and Valkey rate limit (30 mutations / 5 min per store).
     - Delegates execution to existing `owner-catalog` / `stores` domain services (tool-first architecture!) and writes `AuditLog` (`actorType: 'OWNER_AGENT_ASSISTED'`, `toolName`, `beforeJson`, `afterJson`) in the same DB transaction.
- **Tests:** Comprehensive security test suite covering:
  - Flag OFF -> `403 FEATURE_DISABLED`.
  - Unconfirmed call (`confirmedByOwner: false`) -> `400`.
  - Duplicate `agentActionId` -> idempotent replay (mutation applied only once).
  - Price > MRP -> `422 PRICE_EXCEEDS_MRP`.
  - 60% price drop without `highRiskOverride` -> `422 HIGH_RISK_CONFIRMATION_REQUIRED`.
  - 25-item bulk toggle -> `422 BLAST_RADIUS_EXCEEDED`.
  - Restricted item addition -> `422 RESTRICTED_ITEM_BLOCKED`.
  - Forbidden tool (e.g. `update_upi_id`) -> `403 TOOL_FORBIDDEN`.
  - Cross-store RLS isolation test: Store A owner cannot mutate Store B's item via agent tool!

---

## Phase B2: Owner Flutter App Core & Android Native Alarm (`apps/owner-app`)

### B-06: Drift Offline DB, API Client, Auth & 5-Step Guided Onboarding
- **Paths:** `apps/owner-app/lib/core/`, `apps/owner-app/lib/features/auth/`, `apps/owner-app/lib/features/onboarding/`
- **Requirements:**
  1. Set up Drift SQLite tables (`local_store_products`, `local_orders_today`, `pending_mutations`) + connectivity-aware FIFO mutation sync queue + delta pull sync (`updatedSince`).
  2. Implement Dio API client with JWT refresh interceptor, Pino-safe structured logging (no tokens/OTPs/phones), and ARB i18n (`app_en.arb`, `app_kn.arb` with `Noto Sans Kannada`).
  3. Build Auth screen (Language picker, Phone OTP with Android SMS Retriever API — NO `READ_SMS`, DPDP 18+ & store terms consent).
  4. Build 5-Step Setup Wizard designed for the **10-minute rule**: Shop identity + photo, Location (pincode + landmark + optional GPS pin), Hours & delivery/pickup rules, UPI ID & FSSAI, Pick-and-Price starter catalog grid with default MRP / quick % discount -> Publish Shop.
- **Tests:** `flutter analyze`, unit tests for offline mutation queue retry & Drift delta sync, widget tests for 5-step onboarding wizard.

### B-07: Android Native Order Alarm Service & OEM Battery Guide (Kotlin + Flutter)
- **Paths:** `apps/owner-app/android/app/src/main/kotlin/`, `apps/owner-app/android/app/src/main/res/raw/shop_bell.ogg`, `apps/owner-app/lib/core/alerts/`
- **Requirements (per Spec 03 Section 3):**
  1. Implement `OrderAlarmService` (Kotlin Foreground Service) + `FirebaseMessagingService` subclass handling high-priority **data-only** FCM messages (`NEW_ORDER`, `CANCEL_ALARM`).
  2. Create high-importance Android NotificationChannel (`pk_new_orders_alarm`) with looping `shop_bell.ogg` (`USAGE_ALARM`), vibration pattern, and `FullScreenIntent` for locked screens.
  3. Expose `com.paramkirana/order_alarm` `MethodChannel` (`startAlarm`, `stopAlarm`, `checkBatteryOptimization`, `openOemAutostartSettings`).
  4. Build OEM-aware **"Keep Alerts Working"** guided wizard in Flutter detecting `Xiaomi`, `Oppo`, `Vivo`, `Realme`, `Samsung`, `OnePlus` and linking straight to battery/autostart/notification settings.
- **Tests:** Android Kotlin unit tests for payload parsing & channel creation; Flutter widget test for OEM battery guide; manual handset verification test plan documented.

### B-08: 3-Job Home Screen, Order Inbox & Fulfillment UI
- **Paths:** `apps/owner-app/lib/features/orders/`
- **Requirements:**
  1. Bottom nav with strictly **Orders | Items | Share | More** (≥16 sp text, ≥48 dp touch targets, sunlight-readable high contrast, plain words).
  2. Top bar with **"Online ✔" / "Shop Closed"** toggle and alert-health warning pill if permissions/battery settings need attention.
  3. Incoming New Order full-screen overlay / top alert card that silences `OrderAlarmService` immediately on **Accept** or **Reject**.
  4. Order Detail screen:
     - Accept with prep time (`15 / 30 / 45 min`), handle `409` gracefully.
     - Reject with plain-English reason picker.
     - While `ACCEPTED`: tap checkbox to mark item unavailable or lower qty -> updates total & notifies customer.
     - Status progression: **Ready** (shows 4-digit pickup code) -> **Out for Delivery** (1-tap **"Send Delivery Link"** to helper via WhatsApp/Share sheet) -> **Delivered / Picked Up**.
     - **"Mark Payment Received"** button with reminder to verify in owner's own UPI app/soundbox.
- **Tests:** Widget tests covering Accept, Reject, Edit unavailable item total update, and Pickup vs Delivery status flows.

### B-09: Items Management, Share Tab (QR Poster) & More Tab
- **Paths:** `apps/owner-app/lib/features/items/`, `apps/owner-app/lib/features/share/`, `apps/owner-app/lib/features/more/`
- **Requirements:**
  1. **Items Tab:** Instant local Drift search, one-tap Stock On/Off switch (optimistic + offline queued), large custom number keypad for quick price edit (displays MRP & warns if price > MRP), loose-item weight-step editor, Add from Master Catalog, Add Custom Item (shows clear message if server blocks a restricted item).
  2. **Share Tab:** Store link (`paramkirana.in/<slug>`), 1-tap Share on WhatsApp with ready-made copy, on-device printable **QR Poster** PNG/PDF generator, and **Daily Summary** card.
  3. **More Tab:** Edit shop profile/hours/delivery/UPI/FSSAI, Keep Alerts Working (OEM guide), 1-tap Call Support, DPDP account/data controls.
- **Tests:** Widget tests for keypad price edit (including MRP warning), offline stock toggle, and QR poster generation.

---

## Phase B3: AI-Native On-Device Agentic Shell (Shipped Behind Feature Flag = OFF)

### B-10: Kotlin `:ai_engine` Isolated Process Stub & Device Capability Profiler
- **Paths:** `apps/owner-app/android/app/src/main/kotlin/.../ai/`, `apps/owner-app/android/app/src/main/AndroidManifest.xml`, `apps/owner-app/lib/features/ai_assistant/runtime/`
- **Requirements (per Spec 04 Sections 2–3):**
  1. Register `OnDeviceAiService` in `AndroidManifest.xml` running in an **isolated Android process (`android:process=":ai_engine"`)** so any future LLM OOM crash can NEVER kill the main app or `OrderAlarmService`.
  2. Implement `DeviceCapabilityProfiler` (Kotlin) reporting real device RAM MB, free storage MB, CPU ABI (`arm64-v8a`), Android API level, and computed AI tier (`TIER_0_RULE_ONLY`, `TIER_1_SLM_1B`, `TIER_2_SLM_3B`).
  3. Define clean Dart interfaces: `AgentRuntime`, `OnDeviceLlmEngine`, `SpeechInputEngine`, and `ModelManager` (with SHA-256 verification contract). Provide a working **Tier 0 Deterministic Rule Engine** + Mock LLM adapter for tests so the full agentic loop is testable today without bundling any heavy model weights (keep release APK **< 25 MB**!).
- **Tests:** Unit tests verifying `DeviceCapabilityProfiler` tier classification (`2GB -> TIER_0`, `6GB arm64 API 33 -> TIER_1`, `8GB+ -> TIER_2`) and Tier 0 deterministic parsing (*"Tata salt 28 rupees"*, *"Nandini milk out of stock"*).

### B-11: Flutter AI Agent Orchestrator, Drift Grounding & ActionProposalCard UI (Flagged OFF)
- **Paths:** `apps/owner-app/lib/features/ai_assistant/`
- **Requirements (per Spec 04 Sections 4–6):**
  1. Implement `AgentOrchestrator`: takes voice/chat text -> runs local Drift SQLite grounding (`search_store_items`) -> invokes `AgentRuntime` -> validates tool output against `packages/shared` schema rules -> returns either an immediate read answer OR a `ProposedActionDraft` (never auto-executes mutations!).
  2. Build `ActionProposalCard` widget showing product photo, clear **Before → After** diff (e.g., `Tata Salt 1 kg: ₹30 → ₹28`), high-risk warning banner (when delta > 50% or price > MRP), big green **Confirm & Save** button (calls `POST /api/v1/owner/agent/execute` with `confirmedByOwner: true` and UUID `agentActionId`), **Cancel**, and **10-second Undo** snackbar.
  3. Gate ALL UI entry points (mic/chat FAB, More menu item) strictly behind `effectiveFlags.ai_assistant_enabled == true`. Confirm zero AI UI is visible in MVP when flag is `false`.
- **Tests:**
  - Widget test: when `ai_assistant_enabled == false`, zero AI buttons/widgets exist in the widget tree.
  - Widget test (with flag overridden `true` in test): full flow *"Tata salt 28"* -> local Drift match -> `ActionProposalCard` displays `₹30 → ₹28` -> tapping Cancel makes 0 API calls -> tapping Confirm sends `confirmedByOwner: true` with idempotency key.
  - Check APK size build (`flutter build apk --release --split-per-abi`) stays **< 25 MB**.
