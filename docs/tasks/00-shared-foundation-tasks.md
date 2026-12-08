# Milestone 0: Shared Foundation Tasks (Complete Before Splitting Streams)

*Duration: ~4–5 days (jointly by Dev A & Dev B, or 1 dev implements while the other reviews). Once M0 merges to `main`, Developer A and Developer B work 100% independently in parallel.*
*Specs to read first: `AGENTS.md`, `docs/specs/00-architecture-and-boundaries.md`, `docs/specs/01-data-model-and-api-contract.md`.*

---

## F-01: Monorepo & Local Infrastructure Bootstrap
- **Owner:** Shared (Dev A leads)
- **Paths:** `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.eslintrc.*`, `.prettierrc`, `.env.example`, `infra/docker-compose.dev.yml`, `infra/Caddyfile.dev`, `apps/api/` (NestJS skeleton), `apps/web/` (Next.js skeleton), `packages/shared/`, `packages/db/`
- **Requirements:**
  1. Initialize `pnpm` + `Turborepo` monorepo with strict TypeScript (`"strict": true`, `"noImplicitAny": true`).
  2. Create `infra/docker-compose.dev.yml` running **PostgreSQL 16** (with init SQL creating `paramkirana_app` `NOSUPERUSER NOBYPASSRLS` role + enabling `pg_trgm` extension) and **Valkey 8**.
  3. Scaffold bare NestJS app in `apps/api/` with Pino structured logging (redacting `phone`, `otp`, `address`, `authorization`, `token`), OpenAPI/Swagger JSON export (`/api/docs-json`), and `/health` endpoint.
  4. Scaffold bare Next.js (App Router + Tailwind) app in `apps/web/`.
  5. Provide `.env.example` with placeholder values for `DATABASE_URL` (app role), `DATABASE_MIGRATION_URL` (migration role), `VALKEY_URL`, `JWT_PRIVATE_KEY`, `STORAGE_DIR`, `NODE_ENV`.
- **Acceptance Criteria & Tests:**
  - `docker compose -f infra/docker-compose.dev.yml up -d` starts cleanly.
  - `pnpm lint`, `pnpm typecheck`, and `pnpm test` run across all workspaces and pass.
  - `GET http://localhost:4000/health` returns `200 OK` with DB & Valkey connectivity status.

---

## F-02: Shared Domain Package (`packages/shared`)
- **Owner:** Shared (Dev B leads)
- **Depends on:** F-01
- **Paths:** `packages/shared/src/`
- **Requirements:**
  1. Implement canonical Order State Machine in `packages/shared/src/order-state.ts` per Spec 01 Section 2 (`canTransition`, `assertTransition`, `isTerminalStatus`, `isEditableStatus`).
  2. Implement Indian formatting helpers in `packages/shared/src/formatters.ts`:
     - `formatInrFromPaise(paise: number)` (e.g., `12500000 -> "₹1,25,000"`, `2850 -> "₹28.50"`).
     - `formatIstDateTime(utcIso: string)` using `Asia/Kolkata`.
     - `maskPhone(phone: string)` (`+919876543210 -> 98XXXX3210`).
  3. Implement server-enforced restricted-item classifier in `packages/shared/src/restricted-items.ts` (categories + keyword blocklist for tobacco, cigarettes, vapes, nicotine, alcohol, prescription/OTC medicines, lottery).
  4. Create canonical Zod schemas in `packages/shared/src/schemas/` for Auth, Store, Catalog, Cart, Order, Admin, FeatureFlags, and DeliveryLink matching Spec 01.
  5. Create versioned AI Agent Tool schemas & safety bounds in `packages/shared/src/agent-tools.ts` matching Spec 04 Section 4 (allowlisted read/write tools + explicit forbidden-actions list + default policy bounds).
  6. Create canonical i18n key registry in `packages/shared/src/i18n/en.json` and `kn.json` (key parity).
- **Acceptance Criteria & Tests:**
  - Vitest unit tests covering **every valid and invalid transition** in `order-state.ts`.
  - Unit tests for `formatInrFromPaise` (edge cases: ₹0, ₹99.50, ₹1,000, ₹1,25,000, ₹1,00,00,000), `maskPhone`, `restricted-items` (positive & negative cases), and `agent-tools` schema validation.
  - `pnpm --filter @paramkirana/shared test` and `pnpm typecheck` pass 100%.

---

## F-03: Prisma Schema, PostgreSQL RLS Policies & Seed Dataset (`packages/db`)
- **Owner:** Shared (Dev A + Dev B pair/review)
- **Depends on:** F-01, F-02
- **Paths:** `packages/db/prisma/schema.prisma`, `packages/db/prisma/migrations/`, `packages/db/src/client.ts`, `packages/db/src/rls.helper.ts`, `packages/db/prisma/seed.ts`
- **Requirements:**
  1. Write complete `schema.prisma` matching Spec 01 Section 1 (all global and tenant-scoped models, indexes, GIN `pg_trgm` index SQL, unique constraints, paise integer money fields, UTC timestamps).
  2. Create Prisma migration #1 for tables and migration #2 (custom SQL) enabling `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` + `tenant_isolation_policy` on every store-scoped table, granting table permissions to `paramkirana_app` (`NOSUPERUSER NOBYPASSRLS`).
  3. Implement `withStoreContext(prisma, storeId, fn)` and `withSystemContext(prisma, fn)` in `packages/db/src/rls.helper.ts`.
  4. Write idempotent `seed.ts` creating:
     - 1 Admin user (`+919000000000`)
     - 2 Demo Live Stores (`ravi-stores` and `sri-lakshmi-stores` in Bengaluru pincodes `560001`, `560002`) with owners (`+919000000001`, `+919000000002`)
     - 1 Demo Customer (`+919000000010`)
     - 10 Master Categories + 500 curated Karnataka kirana starter products (English + Kannada names + Kanglish synonyms + MRPs + Legal Metrology fields), stocked in both demo stores with slightly different prices
     - Default `FeatureFlag` rows (`ai_assistant_enabled: false`, `ads_enabled: false`, `whatsapp_updates_enabled: false`, `order_escalation_config: { stepsSec: [0, 60, 120, 180, 300] }`).
- **Acceptance Criteria & Tests:**
  - `pnpm --filter @paramkirana/db migrate` and `seed` succeed cleanly on fresh Postgres.
  - **Mandatory RLS Isolation Test Suite (`packages/db/test/rls.spec.ts`):**
    - Connecting via `paramkirana_app`, querying `store_products` or `orders` without setting `app.store_id` returns **0 rows**.
    - Setting `app.store_id = storeA.id` returns ONLY Store A's rows and attempting to read/update/insert Store B's rows fails or returns 0 rows.
    - Verified non-superuser status of `paramkirana_app`.

---

## F-04: Shared NestJS Core (Auth/JWT, Pluggable Adapters, Event Bus, Dev Simulators)
- **Owner:** Shared (Dev B leads)
- **Depends on:** F-02, F-03
- **Paths:** `apps/api/src/common/`, `apps/api/src/adapters/`, `apps/api/src/events/`, `apps/api/src/dev-tools/`
- **Requirements:**
  1. Build Phone-OTP core service + `jose` JWT signing/verification + Auth Guards (`@Roles('CUSTOMER' | 'OWNER' | 'ADMIN')`, `@CurrentStore()`) + Valkey OTP rate limiter (3/15m per phone, 20/15m per IP) + DPDP consent/export/delete shared service.
  2. Define pluggable adapter interfaces + local dev/mock implementations (logged via Pino, stored in-memory for tests):
     - `SmsProvider` (Console/Mock in dev; DLT adapter slot)
     - `FcmProvider` (Mock in dev; Firebase Admin SDK when `FIREBASE_SERVICE_ACCOUNT_JSON` set)
     - `WhatsAppProvider` (Mock in dev; Meta Cloud API slot)
     - `VoiceCallProvider` (Mock in dev; Exotel/Twilio slot)
     - `StorageProvider` (Local disk + **Sharp** WebP 200px/600px generator, magic-byte check, EXIF strip)
  3. Configure BullMQ connection (Valkey) + Socket.IO Gateway (`/realtime` namespace with JWT auth and room join `store:{storeId}` / `order:{orderId}`) + typed internal EventEmitter (`OrderPlacedEvent`, `OrderStatusChangedEvent`, `OrderItemsUpdatedEvent`, `StoreFlagsUpdatedEvent`).
  4. Add `NODE_ENV=development`-only simulator endpoints so Dev A & Dev B can test independently:
     - `POST /api/v1/dev/simulate-customer-order` (for Dev B to trigger real incoming orders + alerts without running `apps/web`)
     - `POST /api/v1/dev/simulate-owner-action` (for Dev A to accept/edit/ready/deliver orders without running `apps/owner-app`)
     - `GET /api/v1/dev/last-otp?phone=...` (dev/test only — returns last generated OTP in test environment without logging it in production).
- **Acceptance Criteria & Tests:**
  - Unit + integration tests for OTP hashing, 5-min expiry, 3-attempt lockout, rate limits, JWT refresh rotation, and Sharp WebP image sanitization.
  - Verify `/api/v1/dev/*` endpoints are NOT mounted when `NODE_ENV=production`.
  - `pnpm lint && pnpm typecheck && pnpm test` passes.

---

## F-05: Flutter App Skeleton & CI Pipeline Setup
- **Owner:** Shared (Dev B scaffolds Flutter; Dev A adds GitHub Actions CI)
- **Depends on:** F-01
- **Paths:** `apps/owner-app/`, `.github/workflows/ci.yml`
- **Requirements:**
  1. Initialize Flutter project in `apps/owner-app/` (`com.paramkirana.owner`), Android `minSdk 26` (Android 8.0), `targetSdk 35`, `Noto Sans Kannada` font asset, ARB i18n setup (`app_en.arb`, `app_kn.arb`), Drift SQLite setup, Dio API client skeleton, Riverpod/Bloc state management.
  2. Add `.github/workflows/ci.yml` running:
     - Job 1 (TS): `pnpm lint`, `pnpm typecheck`, `pnpm test` (with Postgres + Valkey service containers for RLS tests).
     - Job 2 (Flutter): `flutter analyze` & `flutter test`.
     - Job 3 (Web E2E): Playwright tests (wired once Dev A completes A-08).
- **Acceptance Criteria & Tests:**
  - `flutter analyze` and `flutter test` pass in `apps/owner-app/`.
  - Milestone 0 tagged `m0-foundation-complete` — **Dev A and Dev B now diverge onto independent branches!**
