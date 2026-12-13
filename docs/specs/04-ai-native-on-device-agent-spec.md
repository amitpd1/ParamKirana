# Spec 04: AI-Native On-Device Agentic Architecture & Security

*Owner: **Developer B (Owner Stream)** for runtime, tool gateway & Flutter shell; **Shared (`packages/shared/src/agent-tools.ts`)** for tool contracts.*
*Status in MVP (Phase 1): **Architecture, tool contracts, security gateway & UI shell built; switched OFF globally via `ai_assistant_enabled = false`.** Activated in Phase 2 pilot on eligible Android devices.*

---

## 1. Vision & Design Constraints

Kirana store owners should manage their shop offerings — updating prices, toggling stock, adding items from the master catalog, updating opening hours, or asking for today's sales — by **speaking or typing naturally** (e.g., *"Tata salt one kg make it 28 rupees"*, *"Put Nandini milk out of stock"*, *"Reduce all Colgate items by 5%"*), with:
1. **₹0 marginal cloud AI inference cost** — speech and LLM inference run **natively on the owner's Android phone**.
2. **Zero risk to order alerts** — AI inference can NEVER crash, freeze, or bloat the core order-receiving app.
3. **Zero trust in LLM output** — every state-changing action requires explicit human confirmation (Two-Phase Commit) and passes through an unbypassable server-side Policy & Guardrail Engine.
4. **APK stays under 25 MB** — model weights are NEVER bundled in the APK.

---

## 2. Device Tiering & Hardware Capability Profiler

Because Indian kirana owners use ₹8–15k Android handsets with 2 GB to 8 GB RAM, the Owner App includes a `DeviceCapabilityProfiler` (Kotlin) that checks total RAM, available storage, CPU ABI (`arm64-v8a`), Android API level, and NPU/GPU delegate support at startup:

| Tier | Detection Criteria | Inference Mode (When Feature Flag Enabled) | Download Size |
|---|---|---|---|
| **Tier 0 (Fallback / Low RAM)** | RAM < 4 GB or non-`arm64-v8a` or Android < 10 | **Deterministic Voice-to-Action (No LLM).** Uses Android built-in offline `SpeechRecognizer` (`en-IN` / `kn-IN`) + local regex/intent rules + Drift SQLite fuzzy matcher for common commands (`"<item> <price>"`, `"<item> out of stock"`, `"<item> in stock"`). | **0 MB** |
| **Tier 1 (Primary On-Device SLM)** | RAM 4–7 GB, `arm64-v8a`, Android ≥ 12, Free storage ≥ 2 GB | **On-device 0.5B–1.5B 4-bit quantized SLM** (e.g., Gemma 3 1B / Qwen 0.5B–1.5B / FunctionGemma-class) running via **LiteRT-LM** (Apache 2.0) or **`llama.cpp`** (MIT) with grammar-constrained JSON tool calling + offline speech (Android `SpeechRecognizer` or **Sherpa-ONNX**). | **~450 MB – 1.1 GB** (Wi-Fi on-demand) |
| **Tier 2 (High-Capability / NPU)** | RAM ≥ 8 GB or Android AICore available | **On-device 2B–4B SLM** (or system Gemini Nano / AICore where available) for richer multi-step instructions and Kanglish/Kannada phrasing. | **~1.2 – 2.5 GB** (Wi-Fi on-demand) |

---

## 3. On-Device System Architecture (Owner App)

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Flutter Main Process (apps/owner-app) — Order Alerts Protected Here     │
│                                                                         │
│  [Mic / Chat UI]  (Hidden when feature flag ai_assistant_enabled=false) │
│        │                                                                │
│        ▼                                                                │
│  [SpeechInputEngine]  --> Android offline SpeechRecognizer / Sherpa-ONNX│
│        │ (transcript text)                                              │
│        ▼                                                                │
│  [AgentOrchestrator (Dart)]                                             │
│     ├── Local Read Tools --> Drift SQLite (store_products + synonyms)   │
│     ├── Inference Bridge --> Binder IPC to :ai_engine process           │
│     └── Draft Builder    --> Builds [ActionProposalCard] (Before->After)│
│                                     │                                   │
│                    (Owner taps explicit CONFIRM button)                 │
│                                     │                                   │
│                                     ▼                                   │
│              POST /api/v1/owner/agent/execute (Owner JWT)               │
└─────────────────────────────────────┼───────────────────────────────────┘
                                      │
┌─────────────────────────────────────┼───────────────────────────────────┐
│ Isolated Android Process (`android:process=":ai_engine"`)               │
│  - Hosts LiteRT-LM / llama.cpp C++ runtime via JNI                      │
│  - Loads SHA-256 verified model from app-private files/models/          │
│  - Enforces grammar-constrained JSON output matching Tool Schemas       │
│  - Hard memory watchdog; if OOM occurs, OS kills :ai_engine ONLY        │
│    (Main Flutter app & OrderAlarmService keep running uninterrupted!)   │
└─────────────────────────────────────────────────────────────────────────┘
```

### Key Architectural Guarantees
1. **Process Isolation (`android:process=":ai_engine"`):** Declared in `AndroidManifest.xml` as a bound Kotlin `Service` communicating over AIDL/Messenger. If the native LLM engine ever OOMs or segfaults, the main Flutter process and `OrderAlarmService` stay 100% alive, and the UI gracefully shows *"Assistant restarted — please try again."*
2. **On-Demand Model Manager (`ModelManager`):**
   - Fetches signed model manifest from `GET /api/v1/owner/agent/config`.
   - Downloads over Wi-Fi by default (with explicit user consent before mobile-data download), supports resumable download, verifies **SHA-256 hash** before loading, and provides a 1-tap **"Delete AI Model to free space"** button in `More`.
3. **Local Drift SQLite Grounding (Solves Small-Model Hallucination):**
   - Small on-device models (1B–2B) should NEVER guess UUIDs, current prices, or exact SKUs.
   - Instead, the orchestrator executes a deterministic **local search step** against the Drift SQLite cache (`search_store_items`) using trigram/fuzzy + Kanglish synonym matching, injects only the **top 5 matched store items** (with `storeProductId`, `nameEn`, `currentPricePaise`, `mrpPaise`, `inStock`) into a compact prompt window (< 1,024 tokens), and constrains the model output to a strict JSON tool call!

---

## 4. Canonical Agent Tool Registry (`packages/shared/src/agent-tools.ts`)

All tool definitions are versioned Zod schemas shared between Flutter (client validation + grammar schema) and NestJS (server execution + policy checks).

### 4.1 Read-Only Tools (Execute Locally or via Read API — No Confirmation Needed)
| Tool Name | Input Schema | Execution |
|---|---|---|
| `search_store_items` | `{ query: string, limit?: number (max 10) }` | Local Drift SQLite fuzzy + synonym search |
| `search_master_catalog` | `{ query: string, categoryId?: uuid, limit?: number (max 10) }` | API `GET /api/v1/owner/master-catalog` |
| `list_out_of_stock_items` | `{ limit?: number (max 50) }` | Local Drift SQLite |
| `get_store_hours` | `{}` | Local store cache |
| `get_daily_summary` | `{ date?: "YYYY-MM-DD" }` | API `GET /api/v1/owner/summary/daily` |

### 4.2 Mutating Tools (Strict Two-Phase Commit — Human Preview & Explicit Confirm Required)
| Tool Name | Input Schema | Risk Level & Guardrails |
|---|---|---|
| `update_item_price` | `{ storeProductId: uuid, newPricePaise: int (>0) }` | Checks `newPricePaise <= mrpPaise`; delta > 50% triggers `HIGH_RISK_CONFIRM`. |
| `toggle_item_stock` | `{ storeProductIds: uuid[] (1..20), inStock: boolean }` | Blast radius capped at 20 items per call. |
| `bulk_adjust_category_price` | `{ categoryId: uuid, adjustmentType: "PERCENT" \| "FLAT_PAISE", delta: number, maxItems?: int (<=20) }` | Never exceeds item MRP; rejects > 30% bulk price change without `HIGH_RISK_CONFIRM`. |
| `add_item_from_master` | `{ masterProductId: uuid, pricePaise?: int, inStock?: boolean }` | Defaults to MRP; enforces server restricted-item blocklist. |
| `update_loose_item_price` | `{ storeProductId: uuid, pricePerBaseUnitPaise: int, weightStepsGrams?: int[] }` | Validates allowed weight steps (`100..10000` g). |
| `update_store_hours` | `{ dayOfWeek: 0..6 \| "ALL", openTime: "HH:MM", closeTime: "HH:MM", isClosed?: boolean }` | `dayOfWeek` uses `0 = Sunday … 6 = Saturday` (same as JavaScript `Date.getDay()`). Validated `HH:MM` format in `Asia/Kolkata`; the merged weekly hours are validated with the same `StoreHoursSchema` as the owner Settings screen. |
| `toggle_store_open_status` | `{ isOpenNow: boolean }` | Immediate confirmation card (*"Close shop for new orders?"*). |

### 4.3 Hard-Blocked Capabilities (NEVER Exposed as Tools)
The following actions are **permanently forbidden** from the agent tool registry and rejected by the server if ever attempted:
- Modifying `upiId`, `upiPayeeName`, or any payment/settlement setting.
- Changing owner phone number, login credentials, or staff permissions.
- Deleting or suspending the store, or deleting customer data.
- Accepting, rejecting, cancelling, or editing live customer orders (order fulfillment remains explicit tap-only for reliability & accountability).
- Exporting customer PII (phone numbers, addresses).
- Adding restricted items (tobacco, alcohol, vapes, medicines).

---

## 5. Defense-in-Depth Security & Safety Model

### Layer 1: Feature Flag Kill Switch (Client + Server)
- Controlled by `FeatureFlag("ai_assistant_enabled")` (`defaultValue: false` in MVP).
- **Client:** Hides mic/chat entry points completely when `false`.
- **Server:** `POST /api/v1/owner/agent/execute` checks the flag on every request. If `false` (globally, for the city, or for the store), returns `403 FEATURE_DISABLED` immediately.

### Layer 2: Two-Phase Commit (Draft Diff -> Explicit Owner Confirmation)
- When the on-device agent emits a mutating tool call, the app **NEVER** sends it to the server directly.
- Instead, the Flutter UI renders an **`ActionProposalCard`** showing:
  - Plain-English (and later Kannada) summary of the exact items matched (with product photo!).
  - Exact **Before → After** diff (e.g., `Tata Salt 1 kg: ₹30 → ₹28`).
  - Red warning badge if any guardrail triggers (e.g., *"Price is 60% lower than current price — check carefully!"*).
  - Big green **Confirm & Save** button + **Cancel** button.
- After confirmation, shows a **10-second Undo snackbar** storing the inverse mutation.

### Layer 3: Server-Side Policy & Guardrail Engine (`apps/api/src/modules/agent-gateway/`)
The server assumes the mobile client or LLM could be buggy or compromised and re-validates **everything**:
1. **Authentication & Tenant Isolation:** Uses the owner's normal JWT + `withStoreContext(storeId)` PostgreSQL RLS. Only the `OWNER` role may call the agent endpoints (`STAFF` and `ADMIN` get `403`). No agent service account, no privilege escalation. Mutations are delegated to the same `owner-catalog` / `stores` domain logic used by the owner app's manual screens.
2. **Schema & Allowlist Validation:** Validates `toolName` against the strict allowlist and validates `arguments` with Zod from `packages/shared/src/agent-tools.ts`.
3. **Explicit Confirmation Flag:** Rejects any request where `confirmedByOwner !== true`.
4. **Idempotency:** Requires a client-generated UUID `agentActionId`. Duplicate retries (common on flaky 4G) return the cached previous result rather than applying a discount twice! The server stores a SHA-256 fingerprint of the confirmed request (tool, arguments, `highRiskOverride`); reusing an `agentActionId` for a different request, or one already used by another store, returns `409 AGENT_ACTION_ID_REUSED`.
5. **Business Safety Bounds:**
   - `pricePaise <= 0` -> `422 INVALID_PRICE`.
   - `pricePaise > mrpPaise` -> `422 PRICE_EXCEEDS_MRP`.
   - Single-item price change `> 50%` without `highRiskOverride: true` -> `422 HIGH_RISK_CONFIRMATION_REQUIRED` (returning the computed diff so the UI prompts an extra confirmation).
   - Bulk mutation affecting `> 20` items -> `422 BLAST_RADIUS_EXCEEDED`.
   - Restricted category/keyword match -> `422 RESTRICTED_ITEM_BLOCKED`.
   - Rate limit: max **30 agent mutations / 5 minutes per store** via Valkey (prevents runaway loops).
6. **Immutable Audit Trail:** Writes an `AuditLog` row in the same DB transaction as the catalog/store mutation with:
   - `actorType: 'OWNER_AGENT_ASSISTED'`
   - `toolName`, `agentActionId`, `beforeJson`, `afterJson`, `createdAt`.

### Layer 4: Prompt Injection & DPDP Privacy Hygiene
- **Zero Untrusted Customer Input in Prompts:** Customer names, delivery notes, and order comments are NEVER passed to the owner's AI assistant context.
- **Structured Delimiters:** Local Drift product records passed to the SLM are serialized as minimal JSON fields (`id`, `name`, `price`, `mrp`, `stock`) stripped of control characters.
- **Zero Voice/Transcript Cloud Retention (DPDP-Friendly):** Audio buffers live in RAM only and are discarded immediately after on-device transcription. No voice recordings or raw chat transcripts are uploaded to ParamKirana servers.

---

## 6. What Gets Built in MVP vs. Phase 2

| Component | MVP (Phase 1 — Shipped OFF) | Phase 2 (Enabled via Flag) |
|---|---|---|
| `packages/shared/src/agent-tools.ts` (Zod tool schemas + bounds) | **Built & unit tested** | Extended with Khata / Offer tools |
| `apps/api/src/modules/agent-gateway/` (policy engine, RLS, audit, kill switch) | **Built & fully tested (returns `403` while flag is `false`)** | Enabled per store/city via Control Center |
| Flutter `AgentRuntime`, `SpeechInputEngine`, `OnDeviceLlmEngine` interfaces + Mock/Deterministic engine | **Built & unit tested** | Wire real LiteRT-LM / `llama.cpp` + Sherpa-ONNX binaries |
| Kotlin `:ai_engine` isolated Service stub + `DeviceCapabilityProfiler` | **Built & tested (stubbed inference, real RAM/ABI profiler)** | Bundle native JNI `.so` / Play Feature Delivery module |
| Flutter `ActionProposalCard` (Before -> After diff + Confirm + Undo) | **Built & widget tested (hidden behind flag)** | Exposed via mic/chat FAB on Items & Home screens |
| On-demand SHA-256 `ModelManager` | Interface defined | Full download/verify/delete UI + hosted GGUF/LiteRT model CDN |
