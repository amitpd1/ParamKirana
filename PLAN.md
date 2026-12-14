# ParamKirana: a free digital shop for every small grocery store

*Final draft v3.0 · 8 Dec 2026 · Replaces v2.1 (1 Nov 2026), v2 (24 Oct 2026) and v1 (18 Oct 2026)*

**How to read this**
- Section 1 is the summary. Sections 2–16 are the detail. Section 17 lists what is decided and what is still open, with the first 30 days. Section 18 specifies the AI-native on-device agentic architecture.
- **Checked** means checked against primary or recent sources on the date shown (links in Appendix C). Where a figure came from a third-party summary, the text says so. **Illustrative** means a planning assumption to validate in Phase 0.
- We are not lawyers or CAs. Section 13 is a checklist for counsel.
- **Engineering specs & agent tasks:** Detailed build specs live in `docs/specs/` and parallel 2-developer task lists live in `docs/tasks/`.

**What changed in v3.0 (2-developer & AI-native refinement)**
- **2-developer + AI-agent execution model:** Refactored delivery around 2 developers (Dev A: Consumer Storefront + Consumer API + lean Control Center; Dev B: Kirana Owner Flutter App + Owner API + Alerts + AI-Native Shell) working independently after a 1-week shared contract freeze.
- **AI-native on-device agentic architecture (Section 18):** Added a tool-first, security-hardened, on-device voice/chat agentic architecture for store owners to manage products, prices, stock and store settings without technical skill and with ₹0 marginal cloud AI inference cost. Built as a feature-flagged shell (`ai_assistant_enabled = false` in MVP) and switched on post-MVP once device-tier models are validated.
- **Resolved v2.1 inconsistencies & gaps:**
  - Fixed map-pin contradiction: MVP uses pincode + landmark + optional native GPS coordinates (no interactive map tile server needed until Phase 2).
  - Clarified Control Center v1: built directly as `/admin` routes inside `apps/web` (Next.js) without adding Refine as an extra framework in MVP.
  - Added missing 3-minute automated phone-call adapter specification (pluggable `VoiceCallProvider` behind feature/env config; stubbed in dev, wired to a telephony provider like Exotel/Twilio for pilot).
  - Added PostgreSQL RLS implementation guardrails (non-superuser DB app role + Prisma transaction extension `SET LOCAL app.store_id`), OpenAPI contract generation, Sharp WebP image pipeline, and a phased starter catalog bootstrap (500 staples for dev/alpha → 3,000 for MVP → 30–50k for pilot).

**What changed in v2**
- Name: ParamKirana (working name; trademark and domain checks pending).
- Customers use a web storefront from a store link or QR code. No customer app at launch.
- Each store gets a path on one domain (`paramkirana.in/ravi-stores`). Custom domains are a later paid option.
- Order alerts go by push notification to the owner app. WhatsApp is optional, not needed to place or fulfil an order.
- Routing: the customer picks the store. Location only filters which stores deliver to them. No automatic routing at launch.
- Catalog: one master product record, with a separate store catalog for each store's price and stock.
- Corrected: WhatsApp rate sourcing, the Sarvam pricing wording, the UPI cap wording, the pilot order-volume target, the MVP alert target, and the catalog-size timing.
- v2.1 stack: all software is open source and self-hosted, with no software subscriptions. Flutter, Next.js, NestJS and PostgreSQL (Section 12). Code is written with AI tools under `AGENTS.md`.

**Assumptions**
- Starting from zero: no code, team or pilot stores yet.
- First market is Karnataka. The UI is English first, Kannada second.
- A typical store has 1–3 people. The owner uses a ₹8–15k Android phone on 4G, and uses WhatsApp and UPI daily.
- The core product stays free for stores. Revenue comes later from ads and other sources (Section 11).

---

## Contents
1. Summary
2. Market, wedge, and facts that shape the plan
3. Users and what each needs
4. Product architecture
5. Scope by phase
6. Designing for non-technical owners and customers
7. Catalog: the hardest problem
8. Ordering, WhatsApp, payments, delivery
9. Languages: English first, Kannada next
10. Global Control Center
11. Ads and business model
12. Technology
13. Legal and compliance checklist
14. Go-to-market, operations and team
15. Roadmap, gates and budget
16. Risks and KPIs
17. Decisions and the first 30 days
18. AI-native on-device agentic architecture
- Appendix A: Phase 0 interview guide · B: Services shortlist · C: Sources

---

## 1. Summary

**Goal.** Give every small grocery store a free digital shop that is live in about 10 minutes. Let neighbours order for delivery or pickup without installing anything. Run every store from one Global Control Center. Switch on ads later.

### Core decisions

| # | Decision | Why |
|---|---|---|
| 1 | **One platform, many branded shops.** Each store is a branded "tenant" with its own name, logo, colours, link and QR code. There is no separate app build per store. | Per-store apps would multiply release work, need per-store developer accounts, and risk breaching Google's Repetitive Content rule. One codebase is what makes one Control Center possible. |
| 2 | **Customers order from a web storefront** opened from a store link or QR code. No customer app at launch. | Nothing to install, and it works on any phone. A fix reaches every store at once. |
| 3 | **Owners use one Android app** for orders, items and sharing. | Owners need fast, reliable order alerts, so the app is native. |
| 4 | **Ship a pre-built bilingual master catalog.** Owners pick and price. They never create products. | Catalog entry is the number-one reason shop digitisation stalls. |
| 5 | **Order alerts go by push notification.** WhatsApp is optional and used only for fallbacks and sharing. | Push is free. Since 1 Oct 2026, Meta charges for replies inside the 24-hour window, so WhatsApp can't be the default cost. |
| 6 | **Money goes straight from customer to store** (UPI QR, intent link or cash). The platform never holds money. | Avoids payment-aggregator licensing, settlement and refunds. The UPI fee rules changed on 15 Oct 2026, and small QR merchants stay at zero. |
| 7 | **Pickup and store-run delivery first.** | Fastest to launch, and no logistics partner needed. |
| 8 | **English UI first, Kannada-ready from day 1.** | Adding a language later to a catalog and search engine is expensive. |
| 9 | **Ad-ready, not ad-dependent.** Ad slots and policies exist from day 1, but ads stay off until there are enough stores. Add 2–3 other revenue lines. | Illustrative numbers (Section 11) show ads alone don't cover per-store running cost at kirana scale. |
| 10 | **AI-native by architecture, on-device first, off in MVP.** Every owner catalog/price/stock mutation is exposed as a typed, server-validated tool with a feature-flagged on-device agent shell (`ai_assistant_enabled = false` in MVP). | Lets non-technical owners update prices, stock and offerings by voice or chat later with ₹0 cloud LLM cost, while keeping MVP scope tight and alert reliability untouched. |

### What you need

| Area | What is needed |
|---|---|
| Product and UX | Real research with owners, a designer with low-literacy and vernacular experience, a strict MVP |
| Engineering | Owner app (Flutter, Android first), customer web storefront and Control Center (Next.js), one NestJS API with PostgreSQL. Built with AI coding tools. |
| Catalog and content | Master catalog of 30–50k products by the pilot (English + Kannada, images, MRP, barcodes), and a team to run it |
| Third-party services | Push (FCM, free), an SMS gateway for OTPs (paid per message), WhatsApp Cloud API (optional, paid per message), a Mumbai-region VPS; maps and speech later; payment gateway later. No software subscriptions. |
| Legal and compliance | Company, Play Console organisation account, Meta business verification, SMS DLT, DPDP privacy, FSSAI, Legal Metrology and e-commerce rule checks, trademark clearance for ParamKirana |
| Field ops and support | Onboarding agents, Kannada-speaking support, training videos, QR kits |
| Partners | Distributors, FMCG brands, retailer associations; later ONDC, logistics and credit partners |
| Money | About ₹55–75 lakh (lean) to ₹1.35–1.8 crore (full) to reach a 100–200 store pilot (Section 15), plus a revenue plan beyond ads |
| Measurement | Event tracking from day 1, per-store cost dashboard, weekly interviews with owners and customers |

**Timeline.** Validate (6 weeks) → build MVP (14 weeks) → pilot with 100–200 stores (12 weeks) → city scale (months 8–14) → multi-city and ads (months 14–24).

---

## 2. Market, wedge, and facts that shape the plan

**Market.** India has about 1.4 crore (14 million) kirana stores, and they still handle most grocery sales. Most take orders by phone call, WhatsApp and paper.

**Existing players (teardown in Phase 0).** The space is crowded in pieces:
- Storefront builders: Dukaan, Bikayi, Zopnote, Shopify
- Ledger and billing apps: Khatabook, OkCredit, Vyapar, Zobaze
- ONDC-based apps for kiranas: for example KiranaPro
- Quick commerce: Blinkit, Zepto, Instamart
- B2B stock ordering: Udaan, Jumbotail, and the government-backed DigiDukaan

Most storefront tools make the owner build the catalog and charge a subscription or commission. Statuses change quickly, so re-check each one in Phase 0.

**Our wedge**
1. Free, with no commission.
2. Live in about 10 minutes, because the catalog is pre-built.
3. Vernacular, voice-ready, and built around how kiranas already work.
4. The store owns the customer relationship, unlike quick-commerce apps.
5. One Control Center improves every store at once.

Don't compete on 10-minute delivery. Compete on trust, convenience for regulars, khata (credit) and zero fees.

### Facts that shape the plan (checked 24 Oct 2026)

| Fact | What it means for the plan |
|---|---|
| **WhatsApp pricing.** Meta bills per delivered template message and, from **1 Oct 2026**, also bills service replies and utility templates sent inside the 24-hour window, after a free monthly allowance. Meta's own page confirms the change. The **₹ rates** (marketing ≈ ₹0.86, utility and authentication ≈ ₹0.115) and the **1,000-message allowance** come from third-party summaries of Meta's INR rate card. Confirm both on Meta's card before budgeting. Meta may change rates only on 1 Jan, 1 Apr, 1 Jul or 1 Oct. | Don't rely on WhatsApp for order updates by default. Use push notifications (free) and the store page. Use WhatsApp only for stores that opt in, and for fallbacks. |
| **UPI fees.** From 15 Oct 2026, a 0.4% merchant discount rate applies to person-to-merchant payments above ₹2,000. The ₹300 cap applies to payments of ₹75,000 and above. Small merchants receiving up to ₹1 lakh a month via UPI QR stay at zero. Customers cannot be charged. | Direct-to-store UPI QR keeps stores at ₹0. If we add online checkout later, large monthly-ration baskets (over ₹2,000) may attract the fee. Confirm with the gateway. |
| **DPDP Rules 2025**, notified 13 Nov 2025. Most obligations apply from about May 2027. | We launch into the regime. Build consent, notices (English and Kannada), deletion and breach handling in from the start. |
| **Google Play Repetitive Content policy.** Apps with highly similar functionality, content and user experience are not allowed, and Google suggests one aggregated app. New personal developer accounts must run a closed test with 12 testers for 14 days. Organisation accounts are exempt (per Play Console documentation). | One multi-tenant owner app. Incorporate early and use an organisation account (needs a D-U-N-S number, which can take weeks). |
| **ONDC.** Press reports in mid-2026 cite about 5 lakh sellers and about 90 lakh monthly transactions. **DigiDukaan** (DPIIT and ONDC) is piloting B2B stock ordering for kiranas, with 10,000+ retailers in Hyderabad. | ONDC and DigiDukaan are later channels. Keep the catalog and order model mappable to ONDC. |
| **WhatsApp coexistence** lets the WhatsApp Business app and the Cloud API share one number. In-chat UPI payments exist in India through Razorpay, PayU, BillDesk and UPI intent. Meta scheduled Embedded Signup v2 and v3 for deprecation on 15 Oct 2026, which has now passed. | Phase 3 option for busy stores. Build against the current Embedded Signup version only. |
| **Kannada speech-to-text.** Sarvam AI's base plan is listed at ₹1.25 per audio minute and covers all 22 languages it supports, including Kannada. Bhashini is the government option. | Voice price entry and voice-note ordering in Kannada are feasible. Every minute costs money, so meter it. |

---

## 3. Users and what each needs

| Who | Reality | Needs |
|---|---|---|
| **Store owner** | 30–60 years old, Kannada-first, mid or low-range Android, at the counter all day, phone sometimes shared with family | Never miss an order. Keep stock and prices right with almost no typing. Get paid. Know who owes money. Look professional. |
| **Helper or delivery person** | Younger, same phone constraints | See what to pack and where to go. Call the customer. Mark delivered. |
| **Customer** | Families, working couples, seniors; WhatsApp-native; wary of new apps | Open a link and order in a minute. Reorder the usual list. Know price and availability. Pay cash or UPI. Track the order. |
| **Field agent (ours)** | Onboards 8–10 stores a day | Fast assisted-onboarding mode, targets and incentives |
| **Platform admin (ours)** | Runs thousands of stores | Control, visibility, support tools, safe rollouts |
| **Advertiser (later)** | FMCG brands, local services | Reach specific neighbourhoods, measurable results, brand safety |

---

## 4. Product architecture

```
 CUSTOMERS                       STORE OWNERS                     OUR TEAM
 Web storefront                  Android owner app                "Global Control Center" (web)
 paramkirana.in/<store>          (orders, items, share, khata)    (stores, catalog, settings,
 opened from link, QR, or                                          ads, analytics, support)
 a WhatsApp message
          |                               |                                  |
          +---------------+---------------+----------------------------------+
                          v
           ONE multi-tenant backend (APIs + events)
           stores and settings | catalog | orders | notifications | ads (later) | analytics
                          |
      Postgres | search | images/CDN | push (FCM) | SMS/OTP | WhatsApp (optional) | maps | UPI | voice/AI
```

### The surfaces

| Surface | For | Form |
|---|---|---|
| Owner app | Owners, staff, field agents (assisted-onboarding mode) | Android app (iOS later) |
| Customer web storefront | Neighbours | Web page per store, installable to the home screen. The home-screen icon shows the store's name. |
| Control Center | Our team | Web console |
| Delivery link | Helper or delivery person | One-tap web link (sent by WhatsApp or SMS): address, call button, "delivered" |
| Customer app | Not at launch | Reconsidered after the pilot, once we know how many customers return (Section 17) |

### Store addresses: one domain, one path per store

Each store has a path on one domain: `paramkirana.in/ravi-stores` and `paramkirana.in/sri-lakshmi-stores`. The domain name is a placeholder until availability and trademark checks are done.

- All stores share one site, one codebase and one certificate.
- The Control Center manages every store from one place, and ads appear on one domain.
- Adding a store takes minutes, with no domain setup.
- Later options: a subdomain per store (`ravi-stores.paramkirana.in`), or a store's own domain as a paid add-on.

### What "customised for each store" means
- **Per store:** name, logo, colours (from a safe palette that guarantees contrast), banner, tagline, photos, welcome message, default language, link and QR code, home-screen icon, opening hours, delivery rules, UPI ID, featured items and offers, WhatsApp number (optional).
- **Same for all (controlled globally):** layout, checkout flow, performance, safety rules, ad slots, legal text.

### How the Control Center controls every store
Settings are layered: **global default → city or segment override → store override.** On top sit feature flags (enable for 5% of stores, one city, or one store), kill switches, minimum-app-version enforcement and remote banners. Examples:
- Push a festival banner to every Bengaluru store in two clicks.
- Roll back a checkout bug for all stores in minutes.
- Hard-block a product category platform-wide.
- Run an ad campaign for pincodes 560001–560100 for a week.

### Why not a separate Play Store app per store
- Google's Repetitive Content policy disallows multiple apps with highly similar functionality and suggests aggregating them into one app (checked).
- Every fix would need store-by-store releases. Per-store listings need per-store developer accounts and identity checks.
- Customers will not install an app per kirana.
- It undermines one Control Center and one ad layer.
- A store that still wants its own Play Store app later can have it as an optional paid add-on: a thin wrapper around its storefront, published from the store's own developer account.

---

## 5. Scope by phase

### Phase 1: MVP, "take an order without missing it"

| Surface | Includes |
|---|---|
| **Owner app** | Phone-OTP login. Guided shop setup (name, photo, pincode + optional GPS pin, hours, delivery or pickup, UPI ID, FSSAI). Pick categories and get a starter catalog. Quick price edit and loose-item weight pricing. Stock on or off. Order inbox with a loud looping alert and Accept / Reject / Edit. Status steps: Placed → Accepted → Ready → Out for delivery → Delivered (or Picked up). Share link and QR poster. Daily summary. Support button. English UI, Kannada-ready. **AI-native tool contracts & agent shell scaffolded behind `ai_assistant_enabled = false` flag.** |
| **Customer web storefront** | Store page (`/[store]`), categories, search (English + Kanglish synonyms), cart. Checkout with phone OTP (30-day device trust). Delivery (pincode + landmark + optional GPS pin) or pickup. Cash or UPI QR/intent on delivery or pickup. Order status page. "Reorder last order". Store chooser by pincode. DPDP consent, export and deletion paths. |
| **Control Center v1 (lean)** | Built directly inside `apps/web/src/app/admin` (no extra admin framework in MVP). Store list and verification/approval. Master catalog CSV import and basic edit. Feature flags and kill switches (including `ai_assistant_enabled`). Read-only live order monitor. Announcements. Basic roles and audit log viewer. |
| **Platform** | Multi-tenant backend with enforced PostgreSQL RLS, push notifications (data-only high-priority FCM) with BullMQ escalation fallbacks, WebP image pipeline, OpenAPI contract, server-side agent tool gateway & guardrail engine (disabled by flag), analytics events, ad-slot placeholders and data model (house ads only). |

### Later phases

| Phase | Theme | Adds |
|---|---|---|
| **2: Retention** (pilot) | Make owners and customers come back | Kannada UI. Barcode scan. **On-device AI voice & chat assistant beta (flagged rollout by device RAM tier for catalog, price and stock updates — Section 18).** Photo import from a distributor bill. Khata (credit ledger) with reminders. Offers and coupons. Offer-poster generator. Customer "monthly list" and reorder reminders. Online UPI payment confirmation. Delivery slots. Staff roles. Printable bill or PDF. Low-stock hints. Google Business Profile guide. Referrals. |
| **3: Scale and money** | Grow and start earning | Ads v1 (house, then direct-sold sponsors, then sponsored products). Brand portal. "Nearby stores" by pincode or location. WhatsApp conversational ordering on the store's own number. ONDC seller integration. B2B restock ordering (distributors, DigiDukaan). Optional branded Play Store app. Third-party delivery partners. Loyalty. Credit and insurance referrals. Customer app, if pilot data supports it. |
| **4: Expand** | More cities and depth | Hindi, Tamil, Telugu. iOS owner app. Self-serve ad manager and programmatic fill. Retail-media reporting. Chains and multi-store owners. Billing and POS integrations. AI assistant for owners (restock and pricing hints). |

### Explicitly not in the MVP
Per-store native apps. A customer app. A delivery fleet. Holding customer money. Live ads. Full billing, GST or POS. An aggregator marketplace app. Languages beyond English. Loyalty programmes. Interactive map tiles (Phase 2; MVP uses pincode + landmark + optional GPS coordinates). Active on-device LLM inference and model downloads (scaffolded behind feature flag in MVP, enabled in Phase 2). Saying no to these keeps the MVP achievable for 2 developers using AI coding agents.

---

## 6. Designing for non-technical owners and customers

### Owner app rules
1. **10-minute rule.** From install to "my shop is live and I shared the link" in 10 minutes unassisted, 5 with a field agent. Measure it on every build.
2. **Three jobs on the home screen:** Orders · Items · Share. Everything else sits under "More". Daily tasks take 3 taps or fewer.
3. **See, don't read.** Product photos, icons with labels, colour-coded status (new = orange, accepted = blue, ready = green). Text 16 sp or larger, touch targets 48 dp or larger, high contrast for sunlight.
4. **Never miss an order.** A looping shop-bell sound until acknowledged. The escalation ladder is in Section 8.6. A guided "keep alerts on" setup per phone brand (battery optimisation and autostart on Xiaomi, Oppo, Vivo, Realme, Samsung). An "online ✔" indicator on the home screen.
5. **Pre-fill everything.** Starter catalog by shop type, MRP as default price, standard hours, default delivery radius.
6. **Voice and camera over typing.** Barcode scan, shelf or bill photo, voice for price changes (Kannada later).
7. **Forgiving.** Undo. Confirm destructive actions. One-tap "Out of stock". Edits to an accepted order notify the customer automatically.
8. **Familiar mental model.** The order list looks like chats. Sharing uses the phone's share sheet. Phone number and OTP only: no email, no passwords.
9. **Help is one tap away.** "Call support" button, a 60-second video per task (Kannada), field-agent visits.
10. **Light and resilient.** APK under 25 MB. Runs on 2 GB RAM and Android 8+. Caches today's orders. Queues actions offline. Low-data mode.
11. **Plain words.** "Items", not "catalogue" or "SKU". "Stock on/off", not "inventory".

### Customer rules
1. Store link to visible items in about 3 seconds on 4G. No install. No sign-up until checkout.
2. Search understands English, Kannada and "Kanglish" spellings (voice search later).
3. One-tap reorder of "your usual monthly list".
4. Choose delivery or pickup first. Show fee, minimum and ETA. Addresses via map pin plus landmark text, because Indian addresses are messy.
5. Cash or UPI on delivery by default. No forced prepayment.
6. Trust signals: store name, photo, address, phone, FSSAI number, and "You pay the store directly".
7. A clear status page with "Call the store" and, if the store has enabled it, "WhatsApp the store".

### Owner app screen map
1. Language → phone OTP
2. Shop setup wizard (5 short steps)
3. Add items: category grid → tap what you stock → set prices (big number keypad; skip = MRP)
4. Home: new-orders counter and order list; tabs **Orders | Items | Share | More**
5. Order detail: items with checkboxes (mark unavailable, total updates), Accept / Reject, prep time, Ready, Handover, Payment received
6. Items: search, stock toggle, edit price, add item (scan, voice, search master, custom)
7. Share: link, QR poster (download and print), ready-made messages and offer images
8. More: hours, delivery rules, staff, payments, language, help, khata (Phase 2)

---

## 7. Catalog: the hardest problem

A typical kirana stocks roughly 1,000–3,000 items. No owner will type that in. Treat the catalog as a product and an operation, not a database table.

**Two layers.**
- **Master product (ours).** One record per product, shared by all stores: brand, name in English and Kannada, size or variant, MRP, barcode(s), photo, category, GST rate and HSN code, FSSAI category, and the pre-pack declarations needed for online sale (Section 13).
- **Store product (each owner).** One record per store per product it lists: the store's price, stock status, and offers. Example: Toor dal 1 kg (Brand X), MRP ₹180. Ravi lists it at ₹170, in stock. Sri Lakshmi doesn't list it. Both point to the same master product.

**Launch and growth.** Development and friendly-store alpha start with a **500-product curated Karnataka kirana staples seed** (loaded via CSV/JSON importer) so the 2 developers are never blocked on catalog ops. This expands to a **3,000-product bilingual starter catalog** for the first 10 MVP stores, and grows to **30–50k products** before the 100–200 store pilot. Sources: licensed barcode data (for example GS1 India DataKART), brand-supplied content through a brand portal, our own photography with QC during onboarding, and open data as a supplement. **Never scrape competitors' catalogs or images.**

1. **Pick and price, never create.** The owner selects categories, taps the items they stock (or "add all, then remove"), sets the price (default MRP, or a quick discount %) and toggles stock.
2. **Fast capture tools.** Barcode scan. Photo of a shelf. Photo of a distributor invoice or handwritten list (OCR and an LLM matched to products). CSV or Excel import. Voice entry ("Tata salt one kilo, twenty-eight rupees").
3. **Loose and local items** (rice, dal, sugar, vegetables, milk). A sold-by-weight or volume model with quantity steps (250 g, 500 g, 1 kg), price per kg and a daily price board for produce. A custom item with a photo when there is no master match.
4. **Flywheel.** Custom items that appear in many stores are reviewed and promoted into the master catalog.
5. **Search that fits the market.** Synonyms and transliteration so "togari bele", "ತೊಗರಿ ಬೇಳೆ", "toor dal" and "arhar" all find the same product. "No results" searches feed the catalog backlog.
6. **Quality controls.** Duplicate merge, image standards, price sanity checks (price above MRP is flagged), restricted-category blocklist.
7. **Restricted items.** Cigarettes, vapes and nicotine products, alcohol, prescription medicines and similar are blocked at master-catalog level. A custom item in a restricted category is rejected.

**Team.** 2–3 catalog operators at MVP, 4–6 at pilot, plus review-queue tooling. Budget this as a core cost.

---

## 8. Ordering, WhatsApp, payments, delivery

### 8.1 How an order flows
A customer places an order on the store's web page. The server saves it as **Placed** and sends a push notification to the owner's app. The owner accepts, edits or rejects it. Each status change (Accepted, Ready, Out for delivery, Delivered) updates the customer's status page and sends a push if they allowed it. WhatsApp is not needed for any of this.

### 8.2 Order routing: how a customer reaches the right store
- **Launch:** the customer uses the store's link or QR code. The order goes to that store. No automatic routing.
- **Phase 3:** "Nearby stores." The customer enters a pincode (or allows location). The page lists the stores that deliver there, each with its own prices, stock and delivery time. The customer chooses one.
- **Rules that always apply:** one order, one store (a cart can't span stores). Location filters the choices, and the customer decides.
- **Automatic & associate-kirana spillover routing (Phase 3+, schema-ready today):** When an item is out of stock at Store A (or Store A is closed / times out at 5 min), the platform can offer or route either the full order or the missing items to an opted-in nearby **associate store** (`StoreAssociation`) that carries the exact same `masterProductId` in stock. `Order` carries nullable `originStoreId`, `parentOrderId`, and `routingMode` fields from Day 1 (unused in MVP, `routingMode = DIRECT`) so associate routing and split fulfillment can be switched on later without rewriting the database or breaking store RLS isolation. Always show the fulfilling store and any price difference transparently to the customer.
- **Multi-vertical retail readiness (beyond kiranas):** While MVP focuses strictly on grocery/kirana stores, `Store` and `MasterProduct` include `vertical` (`GROCERY`, `PRODUCE`, `BAKERY`, `STATIONERY`, `HARDWARE`, `APPAREL`, `ELECTRONICS`, `GENERAL`), `variantGroupId`, and flexible `attributesJson` from Day 1, and FSSAI checks are driven by vertical policy rather than hardcoded globally — keeping the platform ready to onboard non-grocery neighbourhood shops in Phase 3–4 without architectural rework.

### 8.3 Order alerts and escalation (proposed; tune in the pilot)

| Time after order | What happens |
|---|---|
| 0 s | Push notification with a looping shop-bell sound. The customer sees "Waiting for the store." |
| 60 s | Second push notification. |
| 2 min | WhatsApp nudge to the owner, if the store has a WhatsApp number on the platform. |
| 3 min | Automated phone call to the owner. |
| 5 min | Order is declined automatically. The customer is told and offered other stores that deliver to them. |

The owner's target is to accept within 60–90 seconds. The alert must reach a live phone in under 5 seconds (p95 target, Section 12).

### 8.4 WhatsApp in three levels

| Level | What | When | Cost |
|---|---|---|---|
| **1. Share and discover** | Ready-made "share my store" message and image, QR codes, and a `wa.me` link that opens the store's own WhatsApp number. | MVP | Free (no API) |
| **2. Optional updates** | Off by default. A store can opt in to send order updates to customers over WhatsApp. Also used for owner fallbacks (step 2 in Section 8.3). OTP can use WhatsApp or SMS. | MVP, opt-in | About ₹0.115 per utility message (third-party figure, confirm on Meta's card) |
| **3. Conversational ordering** | The customer sends text, a voice note or a photo of a list to the store's WhatsApp. The platform parses it, matches the store's items and prices, replies with a cart and a "Confirm and pay" button. The store accepts in one tap. | Phase 3 | Message cost plus speech and AI cost |

**Level 3 notes.** Match deterministically first (fuzzy match against the store's catalog). Call an LLM only for leftovers. Cap usage per customer per day. Don't use Meta's own Business Agent: it is billed per token at roughly US$0.04–0.05 per message (about ₹4), which wipes out kirana margins. Review Meta's current AI-provider policy before launch.

### 8.5 Which WhatsApp number?

| Option | How it works | Pros | Cons | Use |
|---|---|---|---|---|
| **A. One shared platform number** | Optional messages and fallbacks go through the platform's verified account. Store identity comes from the link and template text. | Zero onboarding friction. Fast. | One quality rating for everyone. Generic identity. | **MVP** (optional messages), with strict template and sending governance |
| **B. Per-store number** (Embedded Signup plus coexistence) | The store connects its own WhatsApp Business number. It keeps using the app, and the platform automates messages. | Store brand and trust. Risk isolation. Possibly a free allowance per number (reported; confirm). | Meta's sign-up flow is heavy for non-technical owners, so it needs assisted onboarding. Billing setup. | **Phase 3**, for busy stores |

We connect to the WhatsApp Cloud API directly, so there is no BSP fee: Meta charges only per message. Because we integrate directly, Meta requires our WhatsApp accounts to move to INR billing by 31 Dec 2026. Keep a small adapter layer, so a BSP can be swapped in if approvals become a bottleneck.

### 8.6 Unit-cost check (illustrative, per active store per month)

| Driver | Assumption | Busy store (15 orders/day) | Small store (3 orders/day) |
|---|---|---|---|
| Customer OTPs | WhatsApp or SMS, ₹0.115–0.25 | ₹17–38 | ₹4–8 |
| Cloud, CDN, storage | At scale | ₹15–40 | ₹15–40 |
| Maps and geocoding | Indian provider vs Google | ₹10–45 | ₹5–10 |
| Push notifications | FCM | Free | Free |
| AI and voice | Light use | ₹10–30 | ₹5–10 |
| Support | Tickets and calls | ₹30–60 | ₹30–60 |
| **Total, default (push-first)** | | **≈ ₹80–215** | **≈ ₹60–130** |
| WhatsApp order updates, if the store opts in (2 per order at ₹0.115) | | +≈ ₹104 | +≈ ₹21 |
| **Total with WhatsApp updates** | | **≈ ₹185–320** | **≈ ₹80–150** |

If a store sends all four status updates over WhatsApp, the busy-store messaging line rises to about ₹207.

**How to cut it:** push and in-app updates first. WhatsApp only for stores that opt in. Remember a verified device for 30 days to avoid repeat OTPs. Cache geocodes. Use an Indian maps provider where good enough. Meter voice and AI per store. Build a per-store cost dashboard from day 1.

### 8.7 Payments
- **MVP: cash, pay at pickup, or UPI direct to the store.** The store's UPI QR or a UPI intent link is shown with the exact amount and order reference. The owner taps "Payment received" after seeing it in their own UPI app or soundbox. The platform never touches the money.
  - *Why:* no payment-aggregator licence, no settlement, refund or chargeback burden, a simpler tax position (get a legal opinion), and small merchants stay inside the zero-MDR QR exemption.
  - *Trade-off:* manual confirmation and no auto-reconciliation. Guard against fake "paid" screenshots by having the owner confirm in their own UPI app.
- **Phase 2: auto-confirmed online payments** through a licensed gateway (for example Razorpay, Cashfree, PhonePe PG or PayU) with split settlement to the store. Show the store what it pays. Large monthly-ration baskets (over ₹2,000) are where the 0.4% UPI fee may apply. Confirm how the gateway applies it to non-QR payments.
- **Khata (credit).** A ledger in the app with payment reminders. "Add to khata" is an option the store enables for trusted regulars.

### 8.8 Delivery and pickup
- **Pickup is first-class:** "Ready in 15 min", pickup code, "I'm here" button. Cheapest, and likely the most used option.
- **Store-run delivery:** radius or pincode list, minimum order, fee (free above a set amount), time slots. The delivery person gets a link, not an app.
- **Later:** third-party hyperlocal riders or ONDC logistics, priced per order and shown to the store before it accepts.

---

## 9. Languages: English first, Kannada next

| Layer | Phase 1 (English) | Phase 2 (Kannada) | Notes |
|---|---|---|---|
| UI text | All strings externalised (ICU format). No text baked into images. | Add `kn` | Kannada text is taller and longer: leave room. Bundle a Kannada font (Noto Sans Kannada). |
| Catalog | `name_en` and `name_kn` fields from day 1 | Complete Kannada names for the top 5k items first | Professional translation plus native-speaker review |
| Search | Synonyms and transliteration from day 1 | Kannada keyboard and voice | Handles "Kanglish" |
| Messages | Push, SMS and optional WhatsApp templates in English | Kannada templates (separate approvals) | Kannada SMS is Unicode: 70 characters per segment. Start approvals early. |
| Voice | – | Kannada speech-to-text for price entry | Sarvam AI or Bhashini; meter cost |
| Help content | English videos | Kannada videos by a native speaker | |
| Privacy notice | English | Kannada | DPDP lets users choose English or any language in the Eighth Schedule |
| Process | Pseudo-localisation tests in CI. Translators see screens in context. Native-speaker QA each release. | | |

Adding Hindi, Tamil or Telugu later should then be a content task, not an engineering task.

---

## 10. Global Control Center

| Module | What it does |
|---|---|
| **Stores** | Lifecycle (lead → onboarding → live → dormant → churned). Verification (phone, shop photo, location, FSSAI, UPI name match; GST optional). Suspend or disable. "View as store" read-only support mode (audited). Notes and tags (city, segment). |
| **Branding and templates** | Theme templates. Logo and name moderation. QR poster generator. Store link management. |
| **Config and rollout** | Global, city and store settings layers. Feature flags and staged rollouts. Kill switch. Minimum app version and forced update. Remote banners and messages. |
| **Catalog** | Master products and categories. Brand portal. Translations. Image moderation. Duplicate merge. Review queue for store-submitted items. Price sanity checks. Restricted-category blocklist. |
| **Orders and operations** | Live monitor (unaccepted or stuck orders). SLA dashboards. Dispute notes. Store health score (response time, acceptance rate, stock accuracy). |
| **Messaging** | Template library (push, SMS, WhatsApp). Per-store quotas. Consent logs. Delivery reports. Provider failover. |
| **Ads (later)** | Slots, advertisers, campaigns, creative approval, targeting (city, pincode, store type, time), pacing, frequency caps, reporting, per-store brand-safety rules, revenue-share ledger, invoices. |
| **Analytics** | Funnel (visit → cart → order). Cohort retention. GMV. Active stores. Orders per store per week. Catalog coverage. "No results" searches. Cost per store. Export to BI. |
| **Support** | Ticketing, call and WhatsApp logs, in-app feedback, knowledge base. |
| **Finance (later)** | Ad revenue-share payouts, commissions, invoices, GST. |
| **Admin and security** | Roles (support, catalog, ads, finance, super-admin). Two-factor authentication. Audit logs. Data-access approvals. |
| **Compliance** | Consent versions. Deletion and access requests. Breach log. Grievance workflow. |

---

## 11. Ads and business model

### Principle
Stores get the core product free, so ParamKirana needs a credible revenue plan. Ads are one leg of several.

### Where ads appear
Ads appear on the customer web storefront and, later, any customer app. Never in the owner app. A store's own offers always rank above ads.

### Ad readiness to build now (switched off)
- **Slot registry.** Named slots per page type: top banner on the store page, strip between categories, a "sponsored" row in search, cart upsell strip, order-confirmed page. Each slot has sizes, formats, a maximum per page and a "house-only" flag.
- **Ad decision service** behind a simple interface. Rule-based now (house ads); targeting, pacing and auctions later.
- **Event schema.** Impression, viewable impression, click, add-to-cart from ad, attributed order. Unique IDs, basic fraud filters.
- **Targeting without personal profiling.** City, pincode, store type and size, time of day, language, basket category (contextual).
- **Privacy.** No sale of personal data. Clear consent text.
- **Brand safety.** Global bans (tobacco, alcohol, betting and similar). A per-store blocklist (for example rival grocery apps). A creative review queue. A visible "Ad / Sponsored" label.
- **Store revenue-share ledger from day 1,** even if payouts come later.
- **Performance.** Ads load into reserved space (no layout jump), with a creative size cap, so they never slow the store.

### Stages

| Stage | Stores | What | Gate |
|---|---|---|---|
| **A** | 0–1,000 | No external ads. House ads (festivals, new features) and the store's own banners. | – |
| **B** | 1,000–5,000 | Direct-sold sponsor banners and brand-funded offers, with manual insertion orders and simple reports. | At least 2 paying advertisers; reports show results |
| **C** | 5,000+ | Self-serve ad manager, sponsored products (cost per click), programmatic backfill. | Clean master catalog; brand sales capability |

### Illustrative economics (validate in Phase 0 and Stage B)
- 5,000 active stores × about 600 customer sessions a month × 3 ad impressions = 9 million impressions a month.
- At ₹40–100 per thousand impressions, that is ₹3.6–9 lakh a month, or about **₹70–180 per store per month,** before any revenue share to stores.
- Running cost is about ₹80–320 per store per month, including WhatsApp when a store opts in (Section 8.6).
- **So ads alone do not pay the bills at this scale.** Sponsored-product formats can earn several times more per impression, but need scale, a clean catalog and a brand sales team.

### Other revenue lines to pair with ads
1. **Brand and trade promotions.** FMCG companies spend heavily on retailer visibility and sampling. Offer sponsored offers, new-product launches and aggregated, store-consented, non-personal sales insights.
2. **B2B restock marketplace.** Orders from stores to distributors or brands (via DigiDukaan or ONDC, or our own); earn on the order or from the supplier.
3. **Fintech referrals.** Working-capital loans, insurance and similar products, earning commission through licensed partners.
4. **Optional paid add-ons** (the core stays free): own-branded Play Store app, WhatsApp message credits, own WhatsApp number, POS integration, advanced analytics, own domain.
5. **Payment and delivery revenue share.** Limited because of UPI fee rules, but possible with gateways and delivery partners.

### Protecting store trust
- The store's own offers always rank above ads.
- No ads from direct competitors on a store's page.
- Revenue share to stores (the size is a decision for us; 20–40% is a common starting point).
- A transparent dashboard of what ran on their page.
- A global ads kill switch.

---

## 12. Technology

### Principles
Modular monolith (fast to build, easy to change) on self-hosted open-source services. Tenant isolation through `tenant_id` and Postgres row-level security. API-first. An event stream for analytics and ads. Optimise for low-end devices and weak networks. Cost-aware by design. Everything behind feature flags. **The reliability of the order-alert path is the top objective.**

### Recommended stack (all open source, no software subscriptions)

| Layer | Choice | Licence and notes |
|---|---|---|
| Owner app (Android, iOS later) | **Flutter** (Dart) | BSD licence. Runs well on low-end Android and handles Kannada text well. Firebase Cloud Messaging (free) for push. Drift (MIT) for the offline cache and action queue. |
| Customer store pages | **Next.js** (React, TypeScript) | MIT. Server-rendered and CDN-cached. Store resolved from the path (`/ravi-stores`). Each store gets its own home-screen name and icon. |
| Control Center | **Next.js** (App Router `/admin` inside `apps/web`) | MIT. Same TypeScript monorepo and UI primitives as the storefront; avoids adding Refine as an extra framework for a 2-developer MVP. Refine can be added later if admin complexity warrants it. |
| API and business logic | **NestJS** (TypeScript) + **OpenAPI** | MIT. One modular monolith serving the owner app, store pages and Control Center. Exports `openapi.json` so Consumer and Owner streams develop independently against typed contracts. The order state machine and agent policy guardrails live here and are tested. |
| Database | **PostgreSQL** with row-level security; ORM **Prisma** | PostgreSQL licence; Prisma Apache 2.0. App connects as a **non-superuser, `NOBYPASSRLS` role** and runs `SET LOCAL app.store_id` inside a Prisma transaction extension so cross-store isolation is genuinely enforced. Full-text search with `pg_trgm` to start. |
| Phone OTP login | Own OTP flow in NestJS, tokens with **jose** | MIT. Codes are hashed, rate-limited and short-lived. Human security review before launch. |
| Live updates | **Socket.IO** | MIT. Used while the app or page is open. Push is the main alert, so sockets are a bonus, not the guarantee. |
| Delayed and scheduled work | **BullMQ** on **Valkey** | MIT and BSD. Runs the alert escalation (60 s, 2 min, 3 min, 5 min) and retries. Delayed jobs survive restarts. |
| Files and images | Local disk volume + **Sharp** (WebP resize/thumbnails) served by **Caddy** | Apache 2.0 (`Sharp`). Abstracted behind a `StorageProvider` interface so S3/MinIO/R2 can be swapped in later without code changes. Simple to back up. |
| HTTPS and routing | **Caddy** | Apache 2.0. Automatic, free HTTPS from Let's Encrypt. |
| Search | PostgreSQL full-text and pg_trgm, with a synonym table | Handles "togari bele" and "toor dal" through synonyms. **Meilisearch** (MIT) later if needed. |
| Maps (Phase 2) | **MapLibre** (BSD) with OpenStreetMap data | Not needed for the MVP, which uses pincode and landmark. Self-hosted Nominatim (GPL) for geocoding if needed. |
| SMS, OTP & automated voice call | DLT-registered SMS gateway + pluggable `VoiceCallProvider` (e.g., Exotel / Twilio) | Paid per message/call and not open source. Unavoidable in India. Both sit behind adapter interfaces with local console/mock adapters for development. |
| WhatsApp (optional) | **Meta WhatsApp Cloud API**, direct | No licence fee. Meta charges per message. |
| On-device AI & speech (Phase 2, scaffolded in MVP) | **LiteRT-LM / `llama.cpp`** (Apache 2.0 / MIT) + **Android offline `SpeechRecognizer`** / **Sherpa-ONNX** (Apache 2.0) via Kotlin Platform Channel | Runs natively on Android phones (₹0 cloud AI inference cost). Models downloaded on demand (never bundled in APK), isolated in a separate Android process, and gated by RAM/device tier and Control Center feature flags (Section 18). |
| Analytics and dashboards | **Metabase** (open-source edition) on a read-only database connection; **PostHog** (MIT core) later | |
| Error tracking | **GlitchTip** (MIT, Sentry-compatible) | |
| Uptime and logs | **Uptime Kuma** (MIT); structured logs with **Pino** (MIT) | |
| Feature flags and kill switches | Flags table in PostgreSQL, cached in Valkey; **Unleash** (Apache 2.0) later | |
| Hosting | Two Linux servers (staging and production) on an Indian VPS provider, for example E2E Networks, each running **Docker Compose** | Nightly database dumps copied to a second location. Check current prices. |
| Code and CI/CD | Git on GitHub (free tier) or self-hosted Forgejo or Gitea; GitHub Actions builds and deploys over SSH | |
| Testing | Vitest (MIT), Playwright (Apache 2.0), Flutter integration tests (BSD), Maestro (Apache 2.0) | The order flow and alerts get the most tests. |
| Repository | Monorepo: **pnpm** and **Turborepo** (MIT) for TypeScript; the Flutter app in its own folder | `AGENTS.md` guides AI coding tools. |
| AI coding | An open-source coding agent (for example OpenCode) with a chosen model | The model is the main running cost (see below). |

### Cost of running it
- **Software licences: ₹0.** Every component above is open source or free to use. Google Play has a one-time registration fee (about US$25). Apple's developer programme costs about US$99 a year, once we add iOS.
- **Fixed costs:** two small Linux servers on an Indian VPS provider, a domain name (renewed yearly), and backup storage. Expect a few thousand rupees a month. Check current prices.
- **Usage costs (unavoidable):** SMS for OTPs and alerts through a DLT-registered gateway (paid per message); WhatsApp messages from Meta (per message, optional); speech services in Phase 2 if self-hosting is too slow; payment gateway fees once online payments start.
- **AI coding:** an open-source coding agent is free, but the AI model behind it usually costs money through a hosted API, or needs a capable local GPU.
- **Why not Supabase?** Its core is open source and can be self-hosted without a licence fee. Its managed cloud is paid, and self-hosting it means running many containers and doing upgrades and backups ourselves. Plain PostgreSQL with NestJS has fewer moving parts. Self-hosted Supabase is a valid alternative if we later want built-in login and realtime.

### Quality targets

### Build vs buy

| Buy or rent | Build |
|---|---|
| SMS gateway, WhatsApp Cloud API (optional), push (FCM), payment gateway (later), speech (Phase 2), VPS hosting | Ordering core, catalog and matching, store settings and theming, owner onboarding, Control Center, alerts and escalation, phone login, a simple ad decision service (later). All software used is open source. |

### Quality targets
- New-order alert delivered to a live owner phone in **under 5 seconds (p95)**, with acknowledgement tracked. (The MVP gate is 10 seconds; see Section 15.)
- API p95 under 300 ms. Storefront largest contentful paint under 2.5 s on a mid-range Android over 4G.
- Crash-free sessions at least 99.5%. At least 99.9% availability on the order path.
- Point-in-time database backups. A penetration test before scale.

**Scale reality check.** 10,000 stores × 15 orders a day ≈ 150,000 orders a day, about 2 per second on average. That is modest. The hard problems are alert reliability, catalog quality and ease of use, not throughput.

### Core data model
Store (tenant), User (phone identity) and Role, MasterProduct, StoreProduct (store price and stock), Cart, Order, OrderItem, OrderEvent, Customer (per-store relationship plus global identity), Address, PaymentRecord, LedgerEntry (khata), MessageLog, Settings (layered), FeatureFlag, ConsentRecord, AuditLog, and later AdSlot, Campaign, Creative, Impression and Click.

### Security and privacy
OTP rate limits and device binding. Short-lived tokens. Row-level security. Encryption in transit and at rest. Minimal personal data. Audit logs. Admin roles. A secrets manager. Data export and deletion per store and per customer. WAF and bot protection on the storefront. Abuse controls: block a customer, detect fake orders and fake stores.

### Android specifics to plan for
Notification channels and custom looping sounds. A foreground service while online. OEM battery restrictions. Notification permission on Android 13+. Foreground-service and other Play declarations. Keep a device lab of the 10 most common Indian handsets and test the alert path on all of them.

---

## 13. Legal and compliance checklist

*Take this to a lawyer and a CA early. It is a checklist, not advice.*

| Area | What to do | When |
|---|---|---|
| **Company and brand** | Incorporate (Pvt Ltd or LLP). Startup India / DPIIT recognition. GST registration (SaaS and ad revenue). Trademark search and clearance for **ParamKirana** and the domain before printing QR kits. | Phase 0 |
| **Google Play** | Organisation account (D-U-N-S, can take weeks). Privacy policy. Data Safety form. Account deletion path in-app and on the web. Permission and foreground-service declarations. Avoid SMS-read permissions (use OTP auto-fill APIs). | Phase 0–1 |
| **Meta / WhatsApp** | Business verification. Display-name approval. Templates per language. Opt-in logging. Quality-rating monitoring. | Phase 0–1 |
| **SMS (TRAI DLT)** | Register entity, headers and templates. Respect DND for promotional messages. | Phase 0–1 |
| **DPDP Act and Rules** | Notice and consent in English and Kannada. Purpose limitation. Retention and erasure. Grievance contact. Breach process (tight reporting timelines). Age-gate sign-ups and get verifiable parental consent before processing any under-18 data. Processor agreements with stores and vendors. Decide roles: who is controller and who is processor for store-customer data. | Design now; compliance by about May 2027 |
| **E-commerce rules** | Get a legal opinion on whether the model makes us a marketplace e-commerce entity under the Consumer Protection (E-Commerce) Rules 2020. Add a grievance officer, seller disclosures and fair-practice terms anyway. | Phase 1 |
| **FSSAI** | Capture and display each food store's licence or registration number. Block food sales without one. | Phase 1 |
| **Legal Metrology** | The catalog must carry the mandatory pre-pack declarations (MRP, net quantity, manufacturer or packer details, country of origin, and similar) for items sold online. | Phase 1 |
| **GST** | Confirm obligations for stores (composition or unregistered) and for us (GST on service and ad revenue; e-commerce-operator TCS if we ever collect payments). | Phase 0 opinion |
| **Payments** | Don't hold funds in the MVP. Later, use a licensed payment aggregator with split settlement and a hosted checkout to stay out of card-data scope. | Phase 2 |
| **Restricted items** | Hard-block tobacco, cigarettes, vapes and nicotine products, alcohol, prescription and OTC medicines, lottery and similar. Google Play does not allow apps that facilitate the sale of tobacco or nicotine products (checked), and the owner app is distributed through Play. Enforce it in the master catalog and in custom-item review. | Phase 1 |
| **Ads** | ASCI code and the Consumer Protection misleading-advertisement guidelines. Label "Ad". Banned categories. No sale of personal data. | Before ads |
| **Contracts** | Store terms (including data processing, content rights, ad consent and revenue share). Customer terms and privacy policy. Contractor IP assignment. | Phase 0–1 |
| **Content rights** | Own or license every product image and data record. | Continuous |

---

## 14. Go-to-market, operations and team

### Pick a beachhead
150–300 kiranas inside one tight area, mostly Kannada-speaking, with moderate quick-commerce penetration (so a kirana's convenience matters), a local ally (a distributor or retailer association) and short travel for the field team. Candidates: a tier-2 Karnataka city (Mysuru, Hubballi-Dharwad, Mangaluru, Belagavi) or 3–4 neighbourhoods in Bengaluru. Density gives word of mouth, ad inventory and feasible delivery.

### Winning stores (supply)
- **Channels:** field agents (8–10 stores a day, about 15 minutes each, using the assisted-onboarding mode); onboarding by phone or WhatsApp video call; distributor sales reps as paid referrers per activated store; one store champion per cluster; retailer associations; FMCG field reps.
- **The offer:** free forever, no commission, your customers stay yours, your store page and QR poster in 10 minutes.
- **Starter kit:** counter QR standee, bag stickers, bill-footer stamp, a ready "We're online" image for WhatsApp status.
- **Activation target:** first accepted order within 14 days of going live (aim for 50–60%).
- **Retention hooks:** reliable order alerts, khata, a weekly "your week" summary (orders and sales), training videos, the community.

### Winning customers (demand)
Customers arrive through the store. Convert its regulars: QR at the counter, on bags and on bills; the owner shares the store link with their WhatsApp contacts, status and apartment groups; a Google Business Profile link; a first-order offer later funded by brands; referrals ("invite a neighbour"); the monthly-list reorder feature for retention.

### Support
Kannada and English phone and WhatsApp support. Short video help. A knowledge base. Escalation rules. Aim for fewer than 5 tickets per 100 stores per week at scale.

### Partnerships
Distributors and wholesalers, FMCG brands (catalog content and promotions), retailer associations, NBFC and bank partners (credit), ONDC network participants, logistics partners.

### Team (Current 2-Developer + AI-Agent Reality vs. Scale-Up)

We are starting MVP development with **2 developers assisted by AI coding agents**, split cleanly into two independent streams after a shared 1-week contract freeze (`docs/tasks/00-shared-foundation-tasks.md`):
- **Developer A (Consumer Stream):** Customer web storefront PWA (`apps/web/src/app/[store]`), lean Control Center (`/admin`), 1-page delivery helper link (`/d/[token]`), and consumer/admin API modules (`storefront`, `customer-auth`, `cart`, `customer-orders`, `admin`, `feature-flags`, `ad-slots`).
- **Developer B (Owner Stream):** Kirana Owner Flutter Android app (`apps/owner-app`), Kotlin native bridges (alarm service + on-device AI runtime stub), owner/alerts API modules (`owner-auth`, `stores`, `owner-catalog`, `owner-orders`, `alerts`, `agent-gateway`), and the feature-flagged AI-native agentic shell.

As the pilot scales beyond the first 10 friendly stores, add catalog ops, field onboarding, Kannada support and design capacity:

| Role | MVP (Now) | Pilot (Phase 2) | Scale (Phase 3+) |
|---|---|---|---|
| Engineering — Consumer & Admin (Dev A + AI agents) | 1 | 1–2 | 2–3 |
| Engineering — Owner App, Alerts & AI (Dev B + AI agents) | 1 | 1–2 | 2–3 |
| Product & UX (shared by founders / part-time designer) | Shared | 1 | 1–2 |
| QA & handset testing | Shared | 1 | 1–2 |
| Catalog and content ops | Scripted seed (500 → 3k) | 2–3 | 4–6 |
| Field ops lead and agents | Founders (10 stores) | 1 + 2 | 1 + 5–10 |
| Support (Kannada and English) | Founders | 1 | 3–5 |
| Legal and CA | Retainer | Retainer | Retainer |

If an agency builds the product, keep product ownership, architecture decisions and the owner-app UX in-house.

---

## 15. Roadmap, gates and budget

| Phase | When | Goal | Key deliverables | Exit gate |
|---|---|---|---|---|
| **0. Validate** | Weeks 0–6 | Prove the problem and choose the beachhead | 30 owner and 30 customer interviews. A 4-week concierge pilot with 5–10 stores. A clickable prototype tested with 10 owners. Unit economics v1. Company, Play organisation account and D-U-N-S, Meta verification, DLT and gateway KYC started. Trademark and domain check. Stack and vendors chosen. | At least 7 of 10 owners would use it daily. At least 3 concierge stores get 10+ digital orders a week. Funding and team in place. |
| **1. Build MVP** | Weeks 6–20 | Working end-to-end ordering | Owner app, storefront, Control Center v1, 3,000-product bilingual starter catalog, alerts with fallbacks, analytics, QR kit | 10 friendly stores run 2 weeks with 90%+ of orders accepted. Alerts reach phones in under 10 s on 10 handset models (tightening to under 5 s before the pilot). Crash-free at least 99%. |
| **2. Pilot** | Weeks 20–32 | 100–200 stores in 3–5 neighbourhoods; find product fit | Kannada UI, barcode and voice, khata, offers, online payment confirmation, weekly iteration, field team, master catalog grown to 30–50k | At least 50% of onboarded stores live and 40% weekly-active at week 8. Median at least 10 digital orders per store per week by week 8 (provisional; set the final target from Phase 0 data). Owner NPS at least 40. |
| **3. City scale** | Months 8–14 | 1,000–2,000 stores; repeatable onboarding | Self-serve onboarding, nearby-stores routing, conversational ordering, ONDC and B2B pilots, first ad experiments | Activation at least 60% (first accepted order within 14 days). Cost per active store under ₹150–200 a month. At least 2 paying advertisers. |
| **4. Multi-city and monetise** | Months 14–24 | 5,000–10,000+ stores | Self-serve ads, brand portal, B2B restock, more languages, iOS, integrations | Positive contribution margin per store. At least 2 revenue lines. |

**Pivot rule.** If the concierge pilot averages fewer than about 3 digital orders per store per week after 4 weeks, rethink the wedge. The real need may be khata or restocking rather than ordering.

### Long-lead items to start in Phase 0
Company incorporation, D-U-N-S and Play organisation account, Meta business verification, SMS DLT registration, payment-gateway KYC, GST registration, trademark and domain for ParamKirana, WhatsApp template approvals (per language).

### The Phase 0 concierge pilot
For 5–10 stores, build each a storefront by hand (an existing tool, or a simple web form plus a spreadsheet plus WhatsApp), print QR codes and watch for 4 weeks: how many digital orders, what customers order, how owners cope. It costs a few thousand rupees and one operations person.

### Budget (ballpark; refine with real quotes in Phase 0)

| | Lean path | Full path |
|---|---|---|
| Team | 5–6 people (2–3 developers, part-time designer and QA, founder as product lead) plus 2 field agents in the pilot | 10–14 including catalog, support and field |
| Phase 0 (about 6 weeks) | ₹4–6 lakh | ₹6–10 lakh |
| Phase 1 (about 14 weeks) | ₹25–32 lakh | ₹63–84 lakh |
| Phase 2 (about 12 weeks) | ₹27–36 lakh | ₹66–84 lakh |
| **To end of pilot** | **≈ ₹55–75 lakh** | **≈ ₹1.35–1.8 crore** |

Assumptions: Bengaluru-level salaries, fully loaded; legal, infrastructure and tools included; excludes marketing spend beyond starter kits and incentives. Possible non-dilutive help: Startup India, Karnataka's Elevate programme (check current eligibility), ONDC onboarding support, and hosting credits where offered.

---

## 16. Risks and KPIs

### Top risks

| Risk | Mitigation |
|---|---|
| Stores try it and drift away | Make order alerts rock-solid. Add daily-use features (khata, quick price and stock). Assisted onboarding. Weekly value reports. |
| Customers stay with phone calls and WhatsApp chat | Keep the store link and QR at the counter. One-tap reorder. First-order offers. Optional WhatsApp updates for stores that want them. |
| Catalog effort kills onboarding | Master catalog plus barcode, photo and voice import. A staffed catalog team. |
| Ad revenue is too small or too late | Don't depend on ads alone. Design ad-ready but pair with 2–3 other revenue lines. Keep per-store cost low. |
| Costs grow on a free product (WhatsApp, SMS, maps, AI) | Push-first design. Per-store cost budgets and caps. Cache geocodes. Cheaper providers. A per-store cost dashboard. |
| Missed alerts because of Android battery restrictions | Escalation ladder (Section 8.3). Per-brand setup guide. Test on real handsets. |
| Platform policy risk (Google Play, WhatsApp, payments rules) | One multi-tenant app. Template discipline. Opt-in only. No spam. Two SMS providers as backup. Don't hold funds in the MVP. |
| Competition from quick commerce, ONDC apps and ledger apps adding commerce | Differentiate on zero fees, owner-owned customers, simplicity and vernacular. Integrate with ONDC rather than fight it. |
| Legal and regulatory (DPDP, e-commerce rules, FSSAI, Legal Metrology) | Counsel from Phase 0. Compliance designed in. Restricted-category blocks. |
| Fraud and abuse: fake stores, fake orders, prices above MRP | Store verification. Rate limits. Price checks. Customer blocking. Store health scores. |
| Support load grows faster than revenue | Self-serve Kannada help. Store champions. Automated nudges. Cheap per-ticket channels. |
| Scope creep | A written not-in-MVP list. A weekly scope review. Phase gates. |
| On-device AI OOM crashes or hallucinated price edits on low-end phones | Run inference in an isolated Android process; gate by RAM tier (fallback to deterministic voice-to-search on <4 GB RAM); enforce Two-Phase Commit (human preview + confirm) and server-side MRP/blast-radius guardrails (Section 18). |

### KPIs
- **North Star:** weekly digital orders completed per active store.
- **Stores:** activation (live → first accepted order within 14 days), D30 and D90 retention, orders per store per week, acceptance rate, median time to accept, stock-out cancellation rate, share of items priced, NPS.
- **Customers:** visit → order conversion, 30-day repeat rate, average order value, share using reorder.
- **Platform:** cost per active store per month, support tickets per 100 stores, crash-free sessions, uptime, p95 latency, alert delivery time.
- **Ads (later):** fill rate, viewable CPM, click-through rate, advertiser repeat rate, revenue per store per month, store revenue share paid.

---

## 17. Decisions and the first 30 days

### Decided in v2
1. **Name:** ParamKirana (working name; trademark and domain checks pending).
2. **Customers:** web storefront from a store link or QR code. No customer app at launch.
3. **Store addresses:** one domain, one path per store (`paramkirana.in/<store>`). Own domains later as a paid option.
4. **Owners:** one Android app.
5. **Routing:** the customer picks the store. Location only filters choices. No automatic routing at launch.
6. **Alerts:** push notifications to the owner app, with a fallback ladder. WhatsApp optional.
7. **Money:** straight to the store (UPI QR or cash). The platform never holds it.
8. **Delivery:** pickup and store-run delivery first.
9. **Languages:** English first, Kannada next, built in from day one.
10. **Stack:** all open-source software, self-hosted on Indian servers, with no software subscriptions (Section 12). Flutter, Next.js, NestJS and PostgreSQL.
11. **AI-native architecture:** tool-first backend and on-device voice/chat agent shell built into the owner app behind `ai_assistant_enabled = false` in MVP, using zero-cost on-device inference in Phase 2 (Section 18).
12. **2-developer independent split:** Dev A owns the consumer storefront, consumer APIs and lean Control Center; Dev B owns the owner Flutter app, owner APIs, order alerts and AI-native shell (`docs/tasks/`).

### Still open (decide before Phase 0 ends)
1. **Beachhead.** Which Karnataka city or Bengaluru neighbourhoods? Do you have a local ally (distributor, association, family network)?
2. **Funding and runway.** Bootstrapped, angel or institutional? This decides lean or full.
3. **Team.** Developers or a technical co-founder, or hire or use an agency?
4. **Customer app.** Revisit after the pilot: do customers come back often enough to justify one?
5. **Ad philosophy.** Revenue share with stores (what percentage)? Which advertiser categories are refused?
6. **Pilot target.** Set the weekly-orders target from Phase 0 data (provisional value: 10 a week).
7. **ONDC.** Open to listing stores on ONDC later? *(Saved as a future option to explore and brainstorm with positives, negatives, and discussion questions in [`docs/strategy/ondc-future-option.md`](./docs/strategy/ondc-future-option.md).)*
8. **Brand clearance.** Confirm ParamKirana is available as a trademark and domain. If not, pick a new name before printing anything.

### First 30 days

| Week | Do |
|---|---|
| **1** | Choose the beachhead. Line up 10 pilot stores. Schedule 20+ store visits. Start incorporation and D-U-N-S. Trademark and domain check for ParamKirana. Book a lawyer and a CA for an initial call. |
| **2** | Run owner and customer interviews (Appendix A). Teardown 5–6 competitor apps. Start the concierge pilot with 5 stores. Draft unit economics v1. |
| **3** | Build a clickable prototype of the owner app and storefront; test with 10 owners. Write architecture decisions and choose the stack. Set up the WhatsApp Cloud API account. Start Meta verification, DLT and Play organisation account. |
| **4** | Freeze MVP scope with acceptance criteria. Hire or engage the team. Plan the 3,000-product starter catalog. Set up cloud, CI and error tracking. Confirm the Phase 1 and 2 gates. |

---

---

## 18. AI-native on-device agentic architecture

### 18.1 Goal and product principle
Kirana owners should be able to update prices, toggle stock, add items from the master catalog, adjust store hours or check daily sales simply by **speaking or chatting** in plain English, Kannada or Kanglish — with zero technical knowledge and **₹0 cloud AI inference cost**.

In MVP (Phase 1), this capability is **turned off via feature flag (`ai_assistant_enabled = false`)**, while the underlying tool contracts, security guardrails, audit logging, and Flutter/Kotlin runtime interfaces are built cleanly into the foundation so switching it on in Phase 2 requires no rewrite.

### 18.2 Hardware reality check (Indian Android handsets)
Because kirana owners use ₹8–15k Android devices (2–8 GB RAM) and the APK must stay under **25 MB**, on-device AI must be **tiered by hardware capability** and models must **never** be bundled in the APK:

| Device Tier | Typical Specs | Capabilities Enabled (Phase 2+) | Model Footprint |
|---|---|---|---|
| **Tier 0 (Low RAM)** | <4 GB RAM or 32-bit ARM | **No on-device LLM.** Deterministic voice-to-action using Android built-in offline `SpeechRecognizer` + local fuzzy catalog matcher + rule parser (e.g., *"Tata salt 28 rupees"*, *"Milk out of stock"*). | 0 MB download |
| **Tier 1 (Mid-range, primary target)** | 4–6 GB RAM, `arm64-v8a`, Android 12+ | On-device quantized **0.5B–1.5B SLM** (4-bit GGUF / LiteRT-LM) with grammar-constrained JSON tool calling + local Drift SQLite grounding + offline speech. | ~450 MB – 1.1 GB on-demand Wi-Fi download |
| **Tier 2 (Upper mid-range / NPU)** | 8 GB+ RAM or Android AICore | On-device **2B–4B SLM** (or system Gemini Nano / AICore where present) for multi-step commands and richer Kanglish/Kannada understanding. | ~1.2 – 2.5 GB on-demand Wi-Fi download |

### 18.3 Architecture: Tool-first, isolated, local-grounded
1. **Shared Tool Contracts (`packages/shared/src/agent-tools.ts`):** Every allowed owner mutation is a versioned Zod schema shared by the API and the Owner App. Manual UI and AI actions invoke the same backend business services.
2. **Process Isolation (Non-negotiable):** The Kotlin native inference engine (`LiteRT-LM` / `llama.cpp`) runs in a **separate Android process (`android:process=":ai_engine"`)**. If a model ever hits an Out-Of-Memory error, Android kills only `:ai_engine` — the main Owner App and the Foreground Order-Alert Service are completely unaffected.
3. **On-Demand Model Manager:** Models are downloaded over Wi-Fi only after owner opt-in, verified with **SHA-256 checksums** against a signed manifest from the API, stored in app-private storage, and deletable in one tap.
4. **Local Catalog Grounding (Drift SQLite):** Instead of asking a small SLM to guess product names or IDs, the agent calls a read-only local search tool (`search_store_items` / `search_master_catalog`) over the phone's Drift database (which already holds the store's products and bilingual synonyms), grounding every action to real IDs and current MRPs.

### 18.4 Allowlisted tools vs. hard-blocked actions
- **Read-only tools (immediate execution):** `search_store_items`, `search_master_catalog`, `get_store_hours`, `get_daily_summary`, `list_out_of_stock_items`.
- **Mutating tools (Two-Phase Commit only — require owner confirmation):** `update_item_price`, `toggle_item_stock`, `bulk_adjust_category_price`, `add_item_from_master`, `update_store_hours`, `toggle_store_open_status`.
- **Hard-blocked (NEVER exposed to the agent):** Changing UPI ID or bank/payout info, changing owner phone/auth, adding/removing staff roles, deleting the store, editing completed/delivered orders, exporting customer PII, or bypassing restricted-item blocks.

### 18.5 Security, safety and compliance guardrails (Defense-in-Depth)
Small SLMs and noisy voice input WILL occasionally mishear numbers or product names. Security is enforced at **four independent layers**:
1. **Two-Phase Commit (Plan → Visual Diff → Explicit Confirm):** Mutating tool calls NEVER execute directly. They produce a high-contrast **Proposed Action Card** showing exact Before → After changes (e.g., `Tata Salt 1 kg: ₹30 → ₹28`), requiring an explicit tap on **Confirm** (plus 10-second Undo after commit).
2. **Server-Side Policy & Guardrail Engine (`agent-gateway` module in NestJS):**
   - Authenticated with the owner's standard JWT + PostgreSQL RLS (`store_id`). Zero privilege escalation.
   - Enforces **MRP ceiling** (flags/blocks price > MRP), **extreme delta protection** (>50% price swing or price ≤ ₹0 requires explicit override confirmation), **blast-radius cap** (max 20 items per single agent batch), and **restricted-item blocklist** (tobacco, alcohol, medicines).
   - Every execution requires a unique `agentActionId` (idempotency key) to prevent duplicate retries on flaky 4G.
3. **Prompt Injection Defense:** Customer-supplied text (names, addresses, order notes) is never injected into the owner agent's prompt context. Tool outputs are strictly delimited JSON records.
4. **Privacy, Audit & Kill Switch:** Voice audio is processed locally on-device and discarded immediately (never uploaded to servers, minimizing DPDP exposure). Every confirmed action is recorded in `AuditLog` with `actorType = 'OWNER_AGENT_ASSISTED'`, `toolName`, `beforeSnapshot`, and `afterSnapshot`. The Control Center feature flag (`ai_assistant_enabled`) acts as an instant global and per-store kill switch on both client and server.

*Full engineering specification: `docs/specs/04-ai-native-on-device-agent-spec.md`.*

---

## Appendix A: Phase 0 interview guide

**Store owners**
- How do you take orders today (phone, WhatsApp, walk-in)? How many a day? What share are regulars?
- What happens when you miss a call or message?
- Who delivers, within what distance, and do you charge?
- How do you track credit (udhaar)? How much is outstanding?
- Which apps do you use daily? Which did you try and abandon, and why?
- What would make you open a new app every day? What would make you stop?
- Who updates prices and stock, and how often?
- How do you restock (distributor visit, calls, apps)?
- Would you accept ads on your store page? Which kinds never?
- Phone model, data plan, and who else uses the phone?

**Customers**
- How do you order groceries now (apps, phone, WhatsApp)? Why the kirana rather than quick commerce?
- What would make you order from your kirana digitally?
- Pickup or delivery? What delivery fee is acceptable?
- Do you buy a monthly list? How do you keep it today?
- How do you prefer to pay? What worries you about paying online?
- Would you install an app for your kirana, or prefer a link? Why?
- Which language do you prefer for an app?

## Appendix B: Software and service shortlist (check in Phase 0)

| Need | Open-source choice (used) | Paid or closed service (only where unavoidable) |
|---|---|---|
| Owner app | Flutter, Drift | none |
| Web and Control Center | Next.js (storefront + `/admin` routes) | none |
| API and database | NestJS, OpenAPI, PostgreSQL, Prisma, Sharp | none |
| Jobs and cache | BullMQ, Valkey | none |
| Live updates | Socket.IO | none |
| Hosting and HTTPS | Docker Compose, Caddy, an Indian VPS | VPS fee |
| Push notifications | Firebase Cloud Messaging (free, Google service) | none |
| SMS, OTP & voice call | none (no open-source route to DLT SMS / PSTN calls) | DLT-registered SMS gateway (MSG91/Kaleyra) + telephony call provider (Exotel/Twilio), per use |
| WhatsApp (optional) | Meta WhatsApp Cloud API, direct | Meta per-message charges |
| Payments (Phase 2) | none | Razorpay, Cashfree, PayU or PhonePe PG, per transaction |
| Maps (Phase 2) | MapLibre, OpenStreetMap, Nominatim | none |
| On-device AI & Speech (Phase 2) | LiteRT-LM / `llama.cpp`, Android offline `SpeechRecognizer`, Sherpa-ONNX | none (₹0 marginal cost; runs natively on owner's phone) |
| Errors, uptime, logs | GlitchTip, Uptime Kuma, Pino | none |
| Analytics and flags | Metabase, PostHog, Unleash | none |
| Testing and CI | Vitest, Playwright, Maestro, GitHub Actions | none (GitHub free tier) |
| AI coding | An open-source agent such as OpenCode | Model API costs |

## Appendix C: Sources (checked 24 Oct 2026)

- Meta, WhatsApp pricing and pricing calendar: https://developers.facebook.com/docs/whatsapp/pricing
- Meta, non-template message pricing (1 Oct 2026 change): https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages
- India WhatsApp rate summaries (third-party, to confirm on Meta's INR card): https://chatmitra.com/blog/whatsapp-business-cost-per-message/ and https://wawcd.com/blog/whatsapp-pricing-change-october-2026
- Meta, coexistence and Embedded Signup: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- Meta, payments in India: https://developers.facebook.com/documentation/business-messaging/whatsapp/payments/payments-in/pg
- UPI MDR from 15 Oct 2026 (Reuters): https://www.reuters.com/world/india/india-payments-authority-sets-04-fee-upi-merchant-payments-above-2000-rupees-2026-09-15/
- UPI MDR (New Indian Express): https://www.newindianexpress.com/business/2026/Sep/15/upi-mdr-what-changes-for-merchants-consumers-and-payments-above-rs-2000-from-october-15
- Google Play Spam policy (Repetitive Content): https://support.google.com/googleplay/android-developer/answer/9899034
- Google Play testing requirements for personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465
- Google Play Developer Program Policy (tobacco and alcohol): https://support.google.com/googleplay/android-developer/answer/18258653
- DPDP Rules 2025 (EY summary): https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025
- DigiDukaan explainer (references PIB release PRID 2272311): https://zobaze.com/blog/digidukaan
- Sarvam AI speech-to-text pricing and Kannada: https://www.sarvam.ai/apis/speech-to-text and https://www.sarvam.ai/apis/speech-to-text/kannada
- Supabase self-hosting and pricing (for the comparison in Section 12): https://supabase.com/docs/guides/self-hosting
