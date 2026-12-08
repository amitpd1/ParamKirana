# Spec 03: Kirana Owner Flutter App, Alerts & Escalation (Developer B)

*Owner: **Developer B (Owner Stream)**. Surfaces: `apps/owner-app` (Flutter + Drift + Kotlin Android native bridges) + `apps/api/src/modules/{owner-auth,stores,owner-catalog,owner-orders,alerts}`.*

*(AI-Native Agentic Shell & `agent-gateway` are specified separately in `docs/specs/04-ai-native-on-device-agent-spec.md` and owned by Developer B.)*

---

## 1. Non-Negotiable Owner App Principles

1. **Order-Alert Reliability is #1:** A new order MUST reach a live Android phone in **< 5 seconds (p95)** (MVP gate: < 10 s across 10 target Indian handsets) and play a **loud, looping shop-bell sound** until the owner acknowledges it.
2. **10-Minute Onboarding Rule:** From APK install to *"my shop is live and I shared the QR/link"* in ≤ 10 minutes unassisted.
3. **3-Job Home Screen:** Bottom navigation has only **Orders | Items | Share | More**. Everyday tasks take ≤ 3 taps.
4. **Low-Literacy & Low-End Device Design:**
   - Text ≥ 16 sp, touch targets ≥ 48 dp, high sunlight contrast, colour-coded badges (New = Orange, Accepted = Blue, Ready = Green, Delivered = Grey).
   - Plain words only (*"Items"*, *"Stock On/Off"* — never *"SKU"* or *"Inventory"*).
   - Base release APK **< 25 MB**, smooth on **2 GB RAM / Android 8+**.
   - Offline-first via **Drift (SQLite)**: caches today's orders and the store's entire item catalog locally; queues price/stock mutations offline with automatic retry and conflict resolution when 4G returns.
5. **i18n from Day 1:** Every string in `lib/l10n/app_en.arb` with matching key structure in `app_kn.arb` (Kannada font `Noto Sans Kannada` bundled/ready).

---

## 2. Screen Map & Functional Specification (`apps/owner-app`)

### 2.1 Auth & Guided 5-Step Shop Setup Wizard
1. **Language & Phone OTP:** Select English (Kannada marked "Coming soon" in MVP), enter phone number, DPDP 18+ & store terms consent, 6-digit OTP auto-read via Android SMS Retriever API (NO `READ_SMS` permission!).
2. **5-Step Setup Wizard (if owner has no store yet):**
   - **Step 1 (Shop Identity):** Shop name (auto-generates URL slug preview `paramkirana.in/<slug>`), shop photo (camera/gallery -> compressed upload), tagline (optional).
   - **Step 2 (Location):** Shop address, landmark, 6-digit pincode, optional one-tap **"Capture GPS Pin"** using Android Location API (no map tile SDK required).
   - **Step 3 (Hours & Fulfillment):** Standard pre-filled hours (e.g., 7 AM–10 PM daily, editable), toggles for Pickup & Store Delivery, delivery pincodes/min order/fee.
   - **Step 4 (Payments & Compliance):** Store UPI ID + Payee Name (for direct customer payments) and FSSAI registration/licence number (required before going `LIVE` for food sales; draft stores can test before admin verification).
   - **Step 5 (Starter Catalog — Pick & Price):** Choose store categories (e.g., Atta/Rice/Dal, Oils, Dairy, Snacks, Beverages) -> pre-selected starter items shown with photos and default MRP -> owner unchecks items they don't carry or applies a quick store-wide discount (e.g. "MRP" or "5% off") -> taps **"Publish Shop"**.

### 2.2 Home & Order Inbox (`Orders` Tab)
- **Top Status Bar:** Prominent **"Online ✔"** / **"Shop Closed"** toggle, plus warning banner if Android battery optimization or notification permission is misconfigured.
- **New Order Full-Screen / High-Priority Alert Overlay:**
  - Triggered by high-priority **data-only FCM** message (or Socket.IO when foregrounded).
  - Plays custom `shop_bell.ogg` in a continuous loop on Android's `ALARM` / high-importance notification channel, vibrating even when screen is locked or Doze mode is active (via Kotlin `OrderAlarmService`).
  - Big green **ACCEPT** and red **REJECT** buttons right on the alert/detail screen. Tapping either immediately silences the alarm.
- **Order List (Chat-like simplicity):** Grouped by `New (Placed)`, `In Progress (Accepted / Ready / Out)`, and `Completed Today`. Shows order number, customer name, item count, total in ₹, fulfillment badge (`Pickup` / `Delivery`), and elapsed time.

### 2.3 Order Detail & Fulfillment Flow
- **When `PLACED`:** Shows items with photos, fulfillment mode, address/landmark, customer note.
  - **Accept:** Pick prep time (`15 min`, `30 min`, `45 min`) -> calls `POST /api/v1/owner/orders/:id/accept`. Handles `409 Conflict` gracefully if handled on another staff phone.
  - **Reject:** Pick plain-English reason (`Item out of stock`, `Shop closing soon`, `Outside delivery area`, `Other`) -> calls `reject`.
- **When `ACCEPTED`:**
  - Each item row has a checkbox / **"Unavailable"** toggle. Marking an item unavailable or lowering quantity calls `PATCH /api/v1/owner/orders/:id/items`, shows the recalculated total, and notifies the customer automatically.
  - Primary CTA button: **"Mark Ready"**.
- **When `READY`:**
  - If `PICKUP`: shows 4-digit pickup code to verify with customer + **"Mark Picked Up"** button.
  - If `DELIVERY`: shows **"Out for Delivery"** button -> transitions order AND offers a one-tap **"Send to Delivery Helper"** button that opens Android Share Sheet / WhatsApp with the signed `/d/<token>` link.
- **Payment Confirmation:** Dedicated **"Mark Payment Received (Cash / UPI)"** button with reminder: *"Confirm in your own UPI app or soundbox before tapping."*

### 2.4 Items Management (`Items` Tab)
- Backed by **Drift local SQLite** for instant (<50 ms) search and scrolling even offline!
- **One-Tap Stock Toggle:** Switch on every row (`In Stock` / `Out of Stock`) with immediate optimistic UI update + offline sync queue.
- **Quick Price Edit:** Tapping the ₹ price opens a **large custom number keypad** (48dp+ keys, shows MRP for reference, warns if price > MRP).
- **Loose Items:** Support setting price per kg/litre and toggling available weight steps (`250 g`, `500 g`, `1 kg`).
- **Add Item:** Search master catalog -> tap to add; OR **"Add Custom Item"** (photo + name + price + category). Server enforces restricted-item blocklist and rejects tobacco/alcohol/medicines with a clear explanation.

### 2.5 Share Tab (`Share`)
- Displays `paramkirana.in/<slug>` with one-tap **Copy Link** and **Share on WhatsApp** (pre-filled message in plain English).
- **Printable QR Poster Generator:** Generates an on-device high-res PNG/PDF poster containing Store Name, QR code, store URL, and *"Scan to Order Online — No App Needed"*, ready to share or print.
- **Daily Summary Card:** Today's accepted orders, completed sales in ₹, pending payment confirmations.

### 2.6 More Tab (`More`)
- Edit shop profile, hours, delivery rules, UPI ID, FSSAI number.
- **Keep Alerts Working (OEM Battery Guide):** Detects device manufacturer (`Xiaomi`, `Oppo`, `Vivo`, `Realme`, `Samsung`, `OnePlus`) via Android `Build.MANUFACTURER` and walks the owner step-by-step with deep links into Android Notification Settings, Battery Optimization Exclusion, and OEM Autostart settings.
- **Help & Support:** One-tap **"Call Support"** button and placeholder for 60-second help videos.
- **AI Assistant Entry Point (Feature-Flagged):** Completely **HIDDEN** when `ai_assistant_enabled === false` (MVP default). See Spec 04.

---

## 3. Android Native Order-Alert Architecture (`android/.../kotlin/`)

Standard FCM `notification` payloads are throttled by Android Doze mode and OEM battery savers (MIUI, ColorOS, FunTouchOS). Therefore:

1. **FCM Payload Format:** Server sends **high-priority (`priority: "high"`) DATA-ONLY FCM messages** (`{ type: "NEW_ORDER", orderId, orderNumber, totalPaise, storeId }`).
2. **Kotlin `OrderAlarmService` (Android Foreground Service):**
   - Registered with `foregroundServiceType="specialUse"` / `mediaPlayback` (declared cleanly in Play Console).
   - On receiving `NEW_ORDER` FCM (even if app is backgrounded or swiped away), starts an ongoing high-importance NotificationChannel (`pk_new_orders_alarm`, `IMPORTANCE_HIGH`, custom `res/raw/shop_bell.ogg`, `AudioAttributes.USAGE_ALARM`, bypasses DND where allowed) with `FullScreenIntent` for locked screens.
   - Looping `MediaPlayer` + vibration pattern runs until the owner taps Accept/Reject/Silence OR until the server sends a `CANCEL_ALARM` FCM message (e.g., accepted on another device or timed out at 5 min).
3. **Flutter <-> Kotlin Channel:** `com.paramkirana/order_alarm` `MethodChannel` exposing `startAlarm(orderId)`, `stopAlarm(orderId)`, `checkBatteryOptimization()`, `openOemAutostartSettings()`.

---

## 4. Server-Side Alert Escalation Engine (`apps/api/src/modules/alerts/`)

Driven by **BullMQ** on **Valkey** with configurable timings from `FeatureFlag("order_escalation_config")` (default: `[0, 60, 120, 180, 300]` seconds):

| Step | Delay (Configurable) | Action | Pre-Condition Check |
|---|---|---|---|
| **0** | `0 s` | Send high-priority data-only FCM to all active owner/staff device tokens for `storeId` + emit Socket.IO `order.placed`. Log in `MessageLog`. | Order exists & `status === 'PLACED'` |
| **1** | `60 s` | Send second high-priority FCM alert (`escalationStep: 1`). | Re-query DB: if `status !== 'PLACED'`, abort & cancel remaining jobs! |
| **2** | `2 min` | If store has `whatsappNumber` & `whatsappOptIn`, send WhatsApp nudge via `WhatsAppProvider`. Otherwise send fallback SMS nudge via `SmsProvider`. | Re-query DB: must still be `PLACED`. |
| **3** | `3 min` | Trigger automated phone call to owner via pluggable `VoiceCallProvider` (stubbed/logged in dev; Exotel/Twilio in pilot). | Re-query DB: must still be `PLACED`. |
| **4** | `5 min` | Atomically transition order `WHERE status = 'PLACED'` -> `DECLINED_TIMEOUT`, write `OrderEvent(SYSTEM)`, send `CANCEL_ALARM` FCM to owner phones, emit `order.status_changed` to customer page. | Atomic SQL conditional update. |

**Cancellation Guarantee:** When `owner-orders` executes `accept` or `reject`, it immediately removes pending BullMQ delayed jobs keyed by `escalation:{orderId}:step-{1..4}` and sends a silent `CANCEL_ALARM` FCM so all devices stop ringing.

---

## 5. Offline Sync Strategy (Drift SQLite)

- **Local Tables:** `local_store_products`, `local_orders_today`, `pending_mutations`.
- **Pull Sync:** On app resume and every 5 min (or on Socket.IO update), calls `GET /api/v1/owner/catalog/items?updatedSince=<lastSyncIso>` to keep local catalog fresh. (This same local Drift catalog also powers zero-latency grounding for the on-device AI agent in Spec 04!)
- **Push Sync (`pending_mutations`):** Price edits and stock toggles write to Drift immediately and enqueue an idempotent mutation (`mutationId`). A connectivity listener drains the queue FIFO whenever network returns. Order Accept/Reject requires online connectivity (with instant retry UI) so two devices never diverge on acceptance.

---

## 6. Testing Requirements (Dev B)

- **Backend Unit & Integration Tests (Vitest):**
  - Order state machine: 100% of valid and invalid transitions.
  - Race condition test: two concurrent `POST /accept` requests on the same `PLACED` order -> exactly one returns `200`, the second returns `409`.
  - Escalation test: mocked BullMQ clock verifies steps 0->4 run in order and auto-decline at 5 min; verifying `accept` at 90 s cancels steps 2, 3, and 4.
  - Restricted-item blocklist test: custom item containing `"Gold Flake"`, `"Marlboro"`, `"Beer"`, `"Paracetamol"` returns `422 RESTRICTED_ITEM_BLOCKED`.
  - **Cross-store RLS isolation test:** Store A's owner JWT cannot read or modify Store B's orders, items, or settings (returns `404`/`403` and zero rows leaked).
- **Flutter Tests (`flutter analyze` & `flutter test`):**
  - Widget tests for 5-step onboarding, order detail accept/edit/recalculate flow, quick keypad price editor (including MRP warning), and stock toggle offline queue.
  - Feature-flag test: verify AI Assistant UI is completely absent from the widget tree when `ai_assistant_enabled == false`.
- **Handset Alert Verification (before MVP exit):** Test FCM wake-up & looping bell from locked/dozed state on real Xiaomi, Samsung, Vivo/Oppo/Realme Android devices.
