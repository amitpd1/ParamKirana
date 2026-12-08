# Spec 00: Architecture, Stack & 2-Developer Ownership Boundaries

*Source of truth: `PLAN.md` v3.0 & `AGENTS.md`. This spec governs repository structure, code ownership, database multi-tenancy, and local/CI workflows for AI coding agents.*

---

## 1. Tech Stack Summary (Locked for MVP)

| Layer | Technology | Rationale & Key Guardrails |
|---|---|---|
| **Monorepo** | `pnpm` + `Turborepo` | Fast workspace builds for TypeScript apps/packages; Flutter lives in `apps/owner-app/`. |
| **Owner Mobile App** | **Flutter (Dart)** + **Drift (SQLite)** + **Kotlin Platform Channels** | Native ARM performance, reliable Kannada rendering, <25 MB APK, offline-first SQLite cache, and Kotlin native bridges for (a) Foreground Order Alarm Service and (b) isolated-process On-Device AI Engine. |
| **Customer Web Storefront & Control Center** | **Next.js (App Router, React, TypeScript)** + **Tailwind CSS** | Fast SSR/ISR (<2.5s LCP on 4G), per-store OpenGraph tags & dynamic PWA manifest (`/[store]`), plus lean Control Center at `/admin` (no Refine framework overhead in MVP). |
| **API & Business Logic** | **NestJS (TypeScript)** + **OpenAPI** + **Pino** | Modular monolith with clean module boundaries between Dev A & Dev B; exports `openapi.json` for typed client generation. |
| **Shared Logic & Contracts** | `packages/shared` (TypeScript + **Zod**) | Single source of truth for Order State Machine (`order-state.ts`), API request/response schemas, i18n keys, ₹/IST formatters, restricted-item rules, and AI Agent Tool Contracts (`agent-tools.ts`). |
| **Database & Multi-Tenancy** | **PostgreSQL 16** + **Prisma** + **Row-Level Security (RLS)** + `pg_trgm` (+ **PostGIS** ready) | Non-superuser `app_user` role (`NOBYPASSRLS`) with Prisma transaction extension running `SET LOCAL app.store_id`. Native `JSONB` attributes support multi-vertical retail beyond groceries; PostGIS enables nearby associate-store spillover routing in Phase 3+. |
| **Queues & Realtime** | **BullMQ** on **Valkey** + **Socket.IO** | Durable delayed jobs for the 0s/60s/2m/3m/5m order alert escalation ladder; Socket.IO for live UI updates. |
| **Push & External Adapters** | **FCM (data-only high-priority)**, pluggable `SmsProvider`, `WhatsAppProvider`, `VoiceCallProvider`, `StorageProvider` (+ **Sharp** WebP) | All external paid services sit behind clean NestJS interfaces with deterministic local mock/console adapters for development and tests. |
| **Hosting & Local Dev** | **Docker Compose** + **Caddy** | `infra/docker-compose.dev.yml` spins up Postgres, Valkey, and MinIO/local static server in one command. |

---

## 2. Repository Layout & Strict 2-Developer Ownership

To allow **Developer A (Consumer Stream)** and **Developer B (Owner Stream)** to work independently using AI coding agents without merge conflicts, every directory has an explicit owner.

```text
paramkirana/
├── AGENTS.md
├── PLAN.md
├── docs/
│   ├── specs/                           # Architecture & feature specs (read-only reference during tasks)
│   └── tasks/                           # Ordered agent-executable tasks per developer
├── packages/
│   ├── shared/                          # [SHARED - Frozen after M0; PR-reviewed changes only]
│   │   └── src/
│   │       ├── order-state.ts           # Canonical order state machine + transitions
│   │       ├── schemas/                 # Zod schemas (auth, storefront, owner, orders, admin)
│   │       ├── agent-tools.ts           # Versioned AI-native tool schemas & safety bounds
│   │       ├── restricted-items.ts      # Server-enforced blocklist categories & keywords
│   │       ├── formatters.ts            # Indian ₹ formatting & Asia/Kolkata date formatting
│   │       └── i18n/                    # Canonical i18n keys (en.json, kn.json placeholder)
│   └── db/                              # [SHARED - Frozen after M0; additive migrations only]
│       ├── prisma/
│       │   ├── schema.prisma            # Core schema
│       │   ├── migrations/              # Prisma migrations + RLS SQL migrations
│       │   └── seed.ts                  # Dev seed (2 demo stores, 500 starter products, demo users)
│       └── src/
│           ├── client.ts                # PrismaClient + tenant RLS transaction extension
│           └── rls.helper.ts            # withStoreContext(storeId, fn) & withAdminBypass(fn)
├── apps/
│   ├── api/                             # NestJS Modular Monolith
│   │   └── src/
│   │       ├── common/                  # [SHARED] Auth guards, JWT (jose), Pino logger, Storage, OpenAPI
│   │       ├── adapters/                # [SHARED] SmsProvider, WhatsAppProvider, VoiceCallProvider, FcmProvider
│   │       ├── events/                  # [SHARED] Internal EventEmitter/BullMQ event bus contracts
│   │       └── modules/
│   │           ├── storefront/          # [DEV A] Public store lookup, catalog browse, Kanglish search
│   │           ├── customer-auth/       # [DEV A] Customer OTP, 30-day device trust, DPDP export/delete
│   │           ├── cart/                # [DEV A] Store-scoped cart validation & total calculation
│   │           ├── customer-orders/     # [DEV A] Place order, cancel (PLACED only), track, reorder
│   │           ├── admin/               # [DEV A] Control Center APIs (stores, master catalog, audit, monitor)
│   │           ├── feature-flags/       # [DEV A] Layered config (global -> city -> store) & kill switches
│   │           ├── ad-slots/            # [DEV A] Ad slot registry & house-ad decision stub (off by default)
│   │           ├── owner-auth/          # [DEV B] Owner OTP login, device/FCM token registration
│   │           ├── stores/              # [DEV B] Guided shop setup, hours, delivery rules, UPI, FSSAI, QR data
│   │           ├── owner-catalog/       # [DEV B] Pick-and-price, bulk pricing, stock toggle, loose/custom items
│   │           ├── owner-orders/        # [DEV B] Atomic accept, reject, item edit, status transitions, delivery link
│   │           ├── alerts/              # [DEV B] BullMQ escalation ladder (0s/60s/2m/3m/5m) & FCM dispatcher
│   │           └── agent-gateway/       # [DEV B] Feature-flagged AI tool executor, policy guardrails & audit
│   ├── web/                             # [DEV A] Next.js App Router (Storefront + Admin + Delivery Link)
│   │   └── src/
│   │       ├── app/
│   │       │   ├── [store]/             # Customer Web Storefront PWA (paramkirana.in/<store>)
│   │       │   ├── stores/              # Pincode store chooser
│   │       │   ├── d/[token]/           # 1-tap delivery helper web page (address, call, mark delivered)
│   │       │   └── admin/               # Lean Control Center v1
│   │       ├── components/
│   │       ├── lib/                     # Typed API client, Socket.IO client, i18n
│   │       └── messages/                # en.json, kn.json
│   └── owner-app/                       # [DEV B] Flutter Android App (iOS-ready)
│       ├── lib/
│       │   ├── core/                    # Config, API client, JWT storage, Drift DB, offline action queue
│       │   ├── features/
│       │   │   ├── auth/                # Language picker, Phone OTP
│       │   │   ├── onboarding/          # 5-step 10-minute shop wizard & starter catalog picker
│       │   │   ├── orders/              # Order inbox, order detail, accept/reject/edit, alarm UI
│       │   │   ├── items/               # Search, stock toggle, keypad price edit, loose/custom items
│       │   │   ├── share/               # Store link, printable QR poster, WhatsApp share sheet
│       │   │   ├── more/                # Hours, delivery rules, UPI, FSSAI, OEM battery guide, help
│       │   │   └── ai_assistant/        # Feature-flagged AI-native shell (hidden when flag=false)
│       │   └── l10n/                    # ARB files (app_en.arb, app_kn.arb)
│       └── android/app/src/main/kotlin/ # Native bridges: OrderAlarmService + OnDeviceAiChannel (:ai_engine)
└── infra/                               # [SHARED]
    ├── docker-compose.dev.yml           # Local Postgres 16, Valkey 8, local upload volume
    ├── docker-compose.prod.yml          # Production stack + Caddy
    ├── Caddyfile
    └── scripts/                         # Backup, DB migrate, OpenAPI export
```

### Rule for Parallel Development (Zero Blocking)
1. **Milestone 0 (Shared Foundation, ~1 week):** Both developers (or one dev running M0 while the other reviews) complete `docs/tasks/00-shared-foundation-tasks.md` first. This freezes the Prisma schema, RLS helpers, `packages/shared` Zod schemas, `order-state.ts`, and `docker-compose.dev.yml`.
2. **Event-Only Runtime Coupling:** Dev A's `customer-orders` module NEVER imports Dev B's `alerts` or `owner-orders` service directly. Instead:
   - When an order is placed (`PLACED`), `customer-orders` commits the DB transaction (Order + `OrderEvent`) and emits a typed event `OrderPlacedEvent` on the internal event bus / enqueues a job on the `order-alerts` BullMQ queue.
   - When Dev B's `owner-orders` transitions an order status, it updates the DB transactionally and emits `OrderStatusChangedEvent`, which broadcasts to Socket.IO rooms `store:{storeId}` and `order:{orderId}`.
3. **Independent Local Testing:**
   - Dev A can trigger owner-side order transitions in local dev using a provided seed/CLI helper or standard API endpoint (`POST /api/v1/dev/simulate-owner-action`, enabled only when `NODE_ENV=development`).
   - Dev B can simulate incoming customer orders in local dev using a seed/CLI helper (`POST /api/v1/dev/simulate-customer-order`, enabled only when `NODE_ENV=development`) without needing the Next.js storefront running!

---

## 3. PostgreSQL Multi-Tenancy & Row-Level Security (RLS) Blueprint

Every store-scoped table MUST have a `store_id UUID NOT NULL` column and an active RLS policy.

### Non-Negotiable Database Role Rule
PostgreSQL automatically **bypasses RLS** for `SUPERUSER` or `BYPASSRLS` roles. Therefore:
1. Migrations run as `DATABASE_MIGRATION_URL` (owner/migration role).
2. The NestJS runtime connects ONLY via `DATABASE_URL` using a restricted `paramkirana_app` role created with `NOSUPERUSER NOBYPASSRLS`.

### RLS Policy Pattern (Applied in SQL Migration)
```sql
ALTER TABLE store_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_products FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON store_products
  USING (
    current_setting('app.bypass_rls', true) = 'true'
    OR store_id = NULLIF(current_setting('app.store_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'true'
    OR store_id = NULLIF(current_setting('app.store_id', true), '')::uuid
  );
```
*(Apply the identical pattern to: `store_products`, `carts`, `cart_items`, `orders`, `order_items`, `order_events`, `store_customers`, `payment_records`, `message_logs`, `store_settings`, `audit_logs` where `store_id` is non-null.)*

### Prisma Transaction Context Helper (`packages/db/src/rls.helper.ts`)
Because PgBouncer / Prisma connection pools reuse connections across requests, `SET LOCAL` MUST execute inside a database transaction (`$transaction`):
```ts
export async function withStoreContext<T>(
  prisma: PrismaClient,
  storeId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.store_id', ${storeId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'false', true)`;
    return fn(tx);
  });
}
```
- **Admin / Public Store Lookup Operations** (e.g., resolving `slug -> storeId`, Control Center cross-store listing) must explicitly call `withSystemContext(prisma, fn)` which sets `app.bypass_rls = 'true'` only inside that audited transaction, and every admin route requires `ADMIN` JWT role + writes an `AuditLog` entry for sensitive reads.

---

## 4. Security, Privacy & Observability Baseline

- **Authentication:** Custom Phone-OTP flow in NestJS. OTPs are 6-digit cryptographically random codes stored as SHA-256 hashes with per-OTP salt, expire in **5 minutes**, max **3 verification attempts**, rate-limited to **3 OTPs / 15 min per phone** and **20 OTPs / 15 min per IP** (backed by Valkey).
- **Tokens:** Signed JWTs via `jose` (EdDSA or RS256):
  - Access token: 15 min TTL (`sub`, `role`, `storeId?`, `deviceId`).
  - Refresh token: 30 days TTL (stored hashed in DB with device binding; enables "remember verified device for 30 days" to minimize SMS OTP costs).
- **PII Masking:** Pino redaction middleware masks `phone`, `address`, `otp`, `authorization`, `token` globally. Helper `maskPhone("9876543210") -> "98XXXX3210"`.
- **Restricted Items:** Server-side `assertNotRestrictedItem(name, category, tags)` runs on master catalog creation, store custom-item submission, and AI agent item additions. Hard-blocks tobacco, cigarettes, vapes, nicotine, alcohol, prescription & OTC medicines, lottery/gambling.
- **Image Pipeline:** Uploads accepted up to 5 MB (JPEG/PNG/WebP), validated by magic bytes, stripped of EXIF metadata, resized via `Sharp` into `thumb` (200px WebP) and `card` (600px WebP), stored via `StorageProvider`.

---

## 5. Verification & CI Gates

Every PR and every completed agent task must pass:
1. `pnpm lint` (ESLint + Prettier)
2. `pnpm typecheck` (`tsc --noEmit`, strict mode, zero `any`)
3. `pnpm test` (Vitest unit + API integration + **mandatory Cross-Store RLS Isolation tests**)
4. For `apps/web` changes: Playwright E2E tests (`tests/e2e/`)
5. For `apps/owner-app` changes: `flutter analyze` and `flutter test`
