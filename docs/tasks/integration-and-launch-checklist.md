# Integration Checkpoints & MVP Launch Checklist

*How Developer A (Consumer) and Developer B (Owner) synchronize cleanly without slowing down parallel execution.*

---

## 1. Sync Cadence & Integration Milestones

Both developers work on independent feature branches merged to `main` via small PRs. Only **4 planned sync checkpoints** are required across MVP development:

| Milestone | Target Timing | Dev A Ready | Dev B Ready | Joint Verification Gate |
|---|---|---|---|---|
| **M0: Shared Foundation** | End of Week 1 | F-01, F-03, CI | F-02, F-04, F-05 | `pnpm lint && pnpm typecheck && pnpm test` (RLS tests green), `flutter analyze && flutter test` green, local Docker stack running. |
| **M1: Core APIs Live** | End of Week 4 | A-01 to A-04 | B-01 to B-05 | Full API end-to-end test: Customer places order via Dev A API -> Dev B BullMQ escalation fires -> Dev B Owner API accepts & edits items -> Dev A Customer API reflects live status & updated total. `agent-gateway` returns `403` when flag is off and passes full guardrail tests when toggled on in test. |
| **M2: End-to-End Ordering** | End of Week 8 | A-05 to A-07 | B-06 to B-08 | **Real cross-surface demo:** Open `paramkirana.in/ravi-stores` on mobile browser -> place order -> real Android phone rings with looping shop bell in **< 5 s** -> owner accepts, marks 1 item unavailable, marks Ready -> customer sees live update + pickup code / UPI QR -> delivery helper opens `/d/:token` and marks Delivered! |
| **M3: Complete MVP + AI Shell** | End of Week 11 | A-08, A-09 | B-09, B-10, B-11 | Admin `/admin` approves a new store, imports 3,000-product catalog CSV, toggles feature flags (confirming `ai_assistant_enabled = false` hides AI UI and blocks server calls), Playwright E2E + Flutter tests + Cross-Store RLS tests all 100% green. Release APK < 25 MB. |
| **M4: Handset Lab & Friendly Store Launch** | Weeks 12–14 | Staging deploy & Caddy HTTPS | 10-handset alert lab testing | 10 friendly kirana stores run for 2 weeks: ≥90% order acceptance, alert delivery <10 s on 10 Indian Android models (tightening to <5 s before pilot), ≥99% crash-free sessions. |

---

## 2. Rules for Modifying Shared Contracts After M0

If either developer discovers a needed change in `packages/shared/` or `packages/db/prisma/schema.prisma`:
1. Make the change **additive and backward-compatible** (never drop or rename an existing column/field without coordinating).
2. Open a small dedicated `chore(contract): ...` PR tagged for the other developer to review within 24 hours.
3. Re-export `openapi.json` and run full CI (`pnpm test` + `flutter test`) before merging.

---

## 3. Non-Code Phase 0/1 Long-Lead Checklist (Run in Parallel with Coding!)

Do NOT wait until M3 to start these — several take 3–6 weeks in India:
- [ ] Company incorporation (Pvt Ltd / LLP) & GST registration
- [ ] D-U-N-S number & Google Play Console **Organisation Account** (avoids personal-account 12-tester delay)
- [ ] Trademark & domain clearance for `ParamKirana` / `paramkirana.in`
- [ ] TRAI **SMS DLT** entity, header, and OTP/order template registration
- [ ] Meta Business Verification (for optional WhatsApp fallbacks) & INR billing readiness
- [ ] Telephony provider account for 3-minute automated call fallback (e.g., Exotel / Twilio)
- [ ] Legal review of DPDP privacy notice (English + Kannada), Store Terms, FSSAI display & E-Commerce Rules opinion
- [ ] Starter catalog sourcing: expand 500-item dev seed to 3,000 bilingual items (licensed/owned images + Legal Metrology declarations — never scrape competitors!)
- [ ] Phase 0 validation: 30 owner interviews, 30 customer interviews, and 4-week concierge pilot with 5–10 friendly stores
