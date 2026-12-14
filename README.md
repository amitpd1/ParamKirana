# ParamKirana

A free, open-source, multi-tenant digital shop platform for small neighbourhood grocery stores (kiranas) in India — built for **2 independent developers + AI coding agents**, with an **on-device AI-native architecture** ready for Phase 2.

![ParamKirana Tech Stack & Future-Proof Architecture](./tech-stack-architecture.png)

## Key Documents

| Document | Purpose |
|---|---|
| [`PLAN.md`](./PLAN.md) | Product, market, operations, compliance, and architecture master plan (v3.0) |
| [`AGENTS.md`](./AGENTS.md) | Non-negotiable coding, security, RLS, testing, and AI-agent rules |
| [`tech-stack-architecture.png`](./tech-stack-architecture.png) | Visual overview of the tech stack & future-proofing hooks |

## Engineering Specs (`docs/specs/`)

1. [`00-architecture-and-boundaries.md`](./docs/specs/00-architecture-and-boundaries.md) — Monorepo layout, 2-developer ownership boundaries, PostgreSQL RLS setup, CI gates
2. [`01-data-model-and-api-contract.md`](./docs/specs/01-data-model-and-api-contract.md) — Prisma data model (multi-vertical & associate-routing ready), Order State Machine, REST & Socket.IO contracts
3. [`02-consumer-storefront-spec.md`](./docs/specs/02-consumer-storefront-spec.md) — Customer Web Storefront PWA (`/[store]`), Delivery Helper link (`/d/[token]`), and Lean Control Center (`/admin`)
4. [`03-owner-app-and-alerts-spec.md`](./docs/specs/03-owner-app-and-alerts-spec.md) — Flutter Android Owner App, Drift offline sync, Kotlin looping order-alarm service, BullMQ escalation ladder
5. [`04-ai-native-on-device-agent-spec.md`](./docs/specs/04-ai-native-on-device-agent-spec.md) — Zero-cost on-device voice/chat agentic architecture (feature-flagged off in MVP), isolated `:ai_engine` process, Two-Phase Commit & server guardrails

## Agent-Ready Parallel Tasks (`docs/tasks/`)

- **Milestone 0 (Shared 1-week contract freeze):** [`00-shared-foundation-tasks.md`](./docs/tasks/00-shared-foundation-tasks.md) (`F-01`–`F-05`)
- **Developer A (Consumer Stream):** [`dev-a-consumer-tasks.md`](./docs/tasks/dev-a-consumer-tasks.md) (`A-01`–`A-09`)
- **Developer B (Owner Stream):** [`dev-b-owner-tasks.md`](./docs/tasks/dev-b-owner-tasks.md) (`B-01`–`B-11`)
- **Integration & Launch Gates:** [`integration-and-launch-checklist.md`](./docs/tasks/integration-and-launch-checklist.md)

## Future Strategy Options (`docs/strategy/`)

- [`ondc-future-option.md`](./docs/strategy/ondc-future-option.md) — Positives, negatives, trade-offs, and brainstorming questions for aligning ParamKirana with ONDC (Retail `RET10`, Logistics, and B2B / DigiDukaan) post-MVP
