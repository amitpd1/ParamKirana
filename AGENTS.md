# AGENTS.md: rules for AI coding agents

This file is read by every AI coding session on ParamKirana. Follow it exactly. If it conflicts with a request, stop and ask.

## 1. What we are building
ParamKirana is a free, multi-tenant digital shop platform for small grocery stores (kiranas) in India.
- **Customers** open a store's web page (`paramkirana.in/<store>`) from a link or QR code and place an order. They do not install an app.
- **Store owners** use an Android app (Flutter) to receive, accept and fulfil orders.
- **Our team** uses the Global Control Center (web) to manage stores, the master catalog and settings.
- A **store** is a tenant. Every piece of data belongs to exactly one store, except the master catalog and platform settings.

**The source of truth is `PLAN.md`.** Read the relevant section before making any product or architecture change. If the plan and the code disagree, tell the user and ask. Do not silently change either.

## 2. Stack (do not change without approval)
| Part | Technology |
|---|---|
| Owner app | Flutter (Dart) in `apps/owner-app/` |
| Customer store pages and Control Center | Next.js (React, TypeScript) in `apps/web/` |
| API and business logic | NestJS (TypeScript) in `apps/api/` |
| Database | PostgreSQL with Prisma (`packages/db/`) |
| Shared logic and types | TypeScript package `packages/shared/` (order state machine, validation schemas, types) |
| Delayed jobs | BullMQ on Valkey |
| Live updates | Socket.IO |
| Push notifications | Firebase Cloud Messaging |
| Hosting | Docker Compose on Linux VPS, Caddy for HTTPS |
| Tests | Vitest, Playwright, Flutter integration tests, Maestro |

**Rules:**
- Use only open-source software. Do not add a dependency whose licence is not open source (MIT, Apache 2.0, BSD or similar), unless the user approves it.
- Do not add any SaaS SDK or paid service (analytics, error tracking, auth, payments, maps) without asking first.
- Do not add a new framework, database or queue when an existing choice already covers the need.
- Pin dependency versions. Explain any new dependency in the commit message.

## 3. Repository layout
```
apps/
  owner-app/        Flutter app (Android first)
  web/              Next.js: store pages (/[store]) and Control Center (/admin)
  api/              NestJS API and BullMQ workers
packages/
  shared/           order state machine, zod schemas, shared types, i18n keys
  db/               Prisma schema, migrations, row-level security SQL
infra/
  docker-compose.*.yml, Caddyfile, backup scripts
docs/
  specs/            architecture, data model, API contract, storefront, owner app & AI specs
  tasks/            parallel agent-ready tasks (shared M0, Dev A consumer, Dev B owner)
```

## 4. Code standards
- TypeScript in strict mode. No `any`. Use `unknown` and narrow it.
- Validate all external input (HTTP bodies, webhooks, queue payloads) with zod schemas from `packages/shared/`.
- Keep modules small. One responsibility per file. Name things in plain English that matches `PLAN.md` terms (store, order, product, catalog, alert).
- No commented-out code. Comments only where the behaviour is not obvious from the code.
- Use `async/await`. Never ignore a Promise.
- Log through Pino. Never use `console.log` in committed code.

## 5. Multi-tenancy and security (non-negotiable)
- Every table that holds store data has a `store_id` column. Every query filters by it.
- Each request sets the store context in the database session (`SET LOCAL app.store_id = ...`) before running queries, and row-level security policies enforce it.
- Every feature that touches store data must have a **cross-store isolation test**: store A's token must not read or change store B's data.
- Never log OTPs, full phone numbers, tokens, or customer addresses. Mask phone numbers as `98XXXX1234`.
- OTP codes are hashed before storage, expire within 5 minutes, and are rate-limited per phone number and per IP.
- Secrets come only from environment variables. Never commit `.env` files or keys. Provide `.env.example` with placeholder values.
- Restricted items (tobacco, cigarettes, vapes, nicotine, alcohol, prescription and OTC medicines) must be blocked on the server, not only in the UI.
- The platform never handles customer money in the MVP. Do not write payment-collection code without approval.

## 6. Order rules (the most important logic)
- Order states and allowed transitions live only in `packages/shared/src/order-state.ts`:
  `PLACED → ACCEPTED → READY → OUT_FOR_DELIVERY → DELIVERED`, plus `REJECTED`, `DECLINED_TIMEOUT` and `CANCELLED` where allowed.
- Every transition is written as an `OrderEvent` row with the actor and timestamp, in the same database transaction as the status change.
- A store can accept an order only once. Use a conditional update (`WHERE status = 'PLACED'`) so two taps cannot both succeed.
- Changing an accepted order (for example marking an item unavailable) recalculates the total and notifies the customer.
- Never delete orders. Cancel or decline them with an event.
- Any change to the order state machine needs unit tests for every transition, including the invalid ones.

## 7. Alerts and escalation
- Creating an order must never wait for a notification to be sent. Enqueue the job and return.
- Escalation follows `PLAN.md` section 8.3: push at 0 s, repeat push at 60 s, WhatsApp nudge at 2 min, automated call at 3 min, auto-decline at 5 min (proposed values; keep them in configuration, not hard-coded).
- Each escalation step checks the order is still `PLACED` before it runs. If the owner has accepted, cancel the remaining steps.
- Push messages must use the high-priority channel with the custom looping sound on Android.

## 8. Languages
- No user-facing text in code. Use i18n keys. English is the default; Kannada is added later as content, not code.
- Flutter: strings in ARB files. Next.js: message files with the same keys.
- Format money as ₹ with Indian digit grouping (for example ₹1,25,000). Use the `Asia/Kolkata` time zone for display; store timestamps in UTC.

## 9. Data protection (DPDP)
- Collect the minimum personal data. Store phone number, name, delivery address and order history only.
- Every feature that creates personal data must also be covered by a deletion path (customer or store) and an export path.
- Record consent with a version number and timestamp.

## 10. Testing (required before a task is finished)
- Every behaviour change has a test. Bug fixes start with a failing test.
- The order flow (place → accept → ready → out → delivered), escalation and cross-store isolation have end-to-end tests with Playwright or the API test suite.
- Before reporting a task as done, run: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and for the owner app `flutter analyze` and `flutter test`. Report the results, including any failures you could not fix.
- Do not disable or skip a failing test to make the build pass. Explain the failure instead.

## 11. Git and changes
- Make small, focused commits with clear messages (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- Never commit secrets, build output, `node_modules`, or local database dumps.
- Database schema changes are made only through Prisma migrations. Never edit a migration that has already been applied.
- Update `PLAN.md` when a product decision or stack choice changes, and say so in the final report.

## 12. Ask before doing these
- Adding any paid service, SDK or subscription.
- Changing the stack in section 2.
- Changing the order state machine or the escalation timings.
- Deleting data, dropping tables or columns, or running destructive commands.
- Deploying to production. Staging deploys are fine when the user asks for them.
- Anything touching payments, consent wording or privacy notices.

## 13. How to work
- Read `PLAN.md`, `AGENTS.md`, and the relevant spec in `docs/specs/` at the start of each session.
- Respect the 2-developer stream boundaries in `docs/specs/00-architecture-and-boundaries.md` so Developer A (Consumer) and Developer B (Owner) never block each other.
- Plan the change in a few sentences, then implement it in small steps.
- When a requirement is unclear, ask one focused question instead of guessing.
- Report back: what changed, which files, how it was tested, and anything still open.
- Keep answers short. The user is not a professional developer, so explain trade-offs in plain language.

## 14. AI-native on-device agent rules (non-negotiable)
- The owner AI assistant runs **on-device** (₹0 marginal cloud inference cost) and is **turned off in MVP** behind `FeatureFlag("ai_assistant_enabled") = false`. Both UI entry points and `POST /api/v1/owner/agent/execute` must respect this kill switch.
- Never bundle LLM or speech model weights inside the Android APK (keep APK < 25 MB). Models must be downloaded on demand and verified via SHA-256.
- On-device inference must run in an isolated Android process (`android:process=":ai_engine"`) so an OOM crash never affects order alerts.
- **Two-Phase Commit:** Mutating agent tools never execute silently. They must present a Before → After preview card and require explicit owner confirmation (`confirmedByOwner: true`) plus a unique `agentActionId` (idempotency key).
- **Server-side guardrails:** Enforce owner JWT + RLS `store_id`, tool allowlist (`packages/shared/src/agent-tools.ts`), MRP ceiling, >50% price-delta high-risk confirmation, bulk blast-radius cap (≤20 items), restricted-item blocklist, and `AuditLog` (`actorType = 'OWNER_AGENT_ASSISTED'`).
- **Hard-blocked from AI tools:** UPI/payment details, auth/phone/staff changes, store deletion, live order acceptance/editing, and customer PII exports.
- Never upload raw voice audio to servers; never pass untrusted customer input (names, notes, addresses) into owner AI prompts.
