# GhostlyTCF — HANDOFF FOR NEXT AI

**Purpose:** If this session hits a free-plan limit, the next AI continues from here. Do NOT re-ask questions already answered in this file. Read this file first, then continue the open task.

**Rule going forward:** At the end of EVERY session, the agent MUST leave an updated copy of this handoff file. Update `Last updated`, `Current task`, `Decisions log`, and `Next steps`. Never end a session without it.

**Last updated:** 2026-12-15 (Europe/Istanbul)
**Project:** GhostlyTCF — TCF Canada exam prep

---

## 1. Project Basics

- **What:** TCF Canada prep, Next.js PWA (installable web app), English + French, independent practice platform, NOT affiliated with France Éducation international, original questions only, All Rights Reserved licence.
- **Deployed:** https://ghostly-tcf.vercel.app/
- **GitHub:** ghositronos18/GhostlyTcf
- **Local path:** `C:\Users\Yeuh1\Documents\GhostlyTcf`
- **Stack:** Next.js, Supabase, Vercel. Keep every technology/stack up to date. No deprecated APIs. Latest stable only.
- **Budget:** $0. Free agents/tools only. Free plans only. Never propose paid tools.
- **PRD priority order:** Task D v1.5.6 + AI Speaking Evaluate implemented in codebase (pending SQL migration & live test-mode verification).

## 2. SECRETS RULE — ALWAYS ON, even if user forgets to paste it

- NEVER ask for or paste: `ADMIN_EMAILS`, service keys, publishable keys, `.env.local`, personal Gmail, admin Gmail, passwords, tokens.
- Use placeholders ONLY: `[ADMIN_EMAIL]`, `[SERVICE_KEY]`, `[SUPABASE_SERVICE_ROLE_KEY]`, `[FLW_SECRET_KEY]`, `[FLW_WEBHOOK_HASH]`, `[GEMINI_API_KEY]`, `[SUPPORT_EMAIL]`, `[APP_ORIGIN]`.
- If a secret is pasted, tell user to rotate it, do NOT repeat it.
- Never commit `.env.local`. Never expose secrets via `NEXT_PUBLIC_`.
- Env names only: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` + `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `GEMINI_API_KEY`, `APP_ORIGIN`.

## 3. Supabase / DB Rules

- **Project ref:** `xoopgiyjnbkptunbfmtn`
- **SQL Editor only** for migrations. NEVER `supabase db push`.
- Migrations additive only.
- Do NOT commit: MP3s, `script1.txt`, `script2.txt`, `.env.local`, unrelated files.
- Do NOT publish content without explicit owner approval.
- Keep Task B, Task A, Writing Attempts, Task D work SEPARATE. Do not rewrite unrelated files.

## 4. Workflow

- User runs commands in VS Code Copilot terminal.
- **Two reviews must agree before lock.** Do not lock / commit until both reviews agree.
- Keep edits scoped cleanly and verify build/lint/tests after changes.

## 5. Completed — DO NOT RE-ASK

- **Task B:** 007 + 008 applied, verified live, pushed. Bulk publish passed, verified live. Create/edit/publish/unpublish verified.
- **Secrets rule doc:** `docs/DEEPSEEK-SECRETS-RULE.md`, committed `b2dae20`, pushed.
- **Attempts pin:** committed `30ea2bb`, pushed.
- **Task A:** Bucket `listening-audio` private, MP3 only, 5 MB max. 2 listening questions `q-list-01-01`, `q-list-01-02`. Migration 009 applied. MP3s uploaded, NOT committed. Listening questions published, playback verified. Committed `30c1690`, pushed.
- **Writing Attempts:** Prompts in `writing_prompts`, NOT `questions`. Version `2026.12.07-starter` published. One attempt per prompt per version. Migration applied, committed `ce1fc0a`, pushed, live verified.
- **Task D v1.5.6 Code Implementation (2026-12-15):**
  - Stripe removed in v1.5.6, replaced by Flutterwave.
  - `@google/genai` installed; legacy v1.4 files removed.
  - `.env.example` updated with placeholders `[FLW_SECRET_KEY]`, `[FLW_WEBHOOK_HASH]`, `[GEMINI_API_KEY]`, `APP_ORIGIN=https://ghostly-tcf.vercel.app/`, `[SUPABASE_SERVICE_ROLE_KEY]`.
  - Wired `src/lib/supabase-admin.ts` and `src/lib/supabase-server.ts` (server-only).
  - Placed 4 routes:
    - `src/app/api/payments/checkout/route.ts` (verbatim)
    - `src/app/api/payments/verify/route.ts` (2-line `noUncheckedIndexedAccess` tweak: `batches[0]?.expires_at ?? null`)
    - `src/app/api/webhooks/flutterwave/route.ts` (verbatim)
    - `src/app/api/speaking/evaluate/route.ts` (verbatim)
  - Wired UI:
    - `src/lib/payments-catalog.ts` (locked prices)
    - `src/components/payments/PaymentStatusBanner.tsx` (exact 9-state union, 3s polling on verify, 60s delayed threshold, stops on terminal states)
    - `src/components/payments/FlutterwaveCheckout.tsx` (3 products, XAF/USD/EUR/CAD, XAF MTN/Orange direct charge + hosted checkout fallback)
    - `src/components/speaking/SpeakingEvaluator.tsx` (client UUID v4 `attemptId`, 202 45s processing retry, 409 new UUID, 402 Buy Credits)
    - Updated `src/app/page.tsx`, `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/dashboard/speaking/page.tsx`, `src/app/(app)/dashboard/unique/page.tsx`, `src/lib/content/loader.ts`, `src/lib/attempts/supabase-store.ts` (`profiles.has_unique_bank`).

## 6. CURRENT TASK — Task D v1.5.6 (Flutterwave + AI Speaking)

**Target Migration:** `supabase/migrations/20261215_task_d_v155_v156.sql` (NOT yet on disk — user must attach/place verbatim and apply via Supabase SQL Editor; do not regenerate).
**Spec authority:** v1.5.5 + v1.5.6 Patch.
**Locked Prices:**
- `unique_bank_unlock`: XAF 8000 / USD 14 / EUR 13 / CAD 19 ("Lifetime, once unlocked.")
- `ai_token_pack_5`: XAF 2500 / USD 5 / EUR 5 / CAD 7
- `ai_token_pack_15`: XAF 6500 / USD 12 / EUR 11 / CAD 16 ("Buy more, last longer — credits expire 12 months after purchase, buying more extends time.")

**Verified locally (2026-12-15):**
- `npm run typecheck` passed.
- `npm run build` passed.
- `npm test` passed (27 files, 269 tests).
- `npm run lint` ran (0 errors in new UI/payment components; 1 pre-existing/verbatim `no-explicit-any` error in `src/app/api/speaking/evaluate/route.ts` plus 7 pre-existing errors in unrelated files).
- Grep check confirmed 0 matches in `src/`, `package.json`, `.env.example`, and `docs/Task-D*` (only the single removal line in this HANDOFF).

## 7. Decisions Log — DO NOT RE-LITIGATE

- **Provider:** Flutterwave ONLY (XAF MTN/Orange direct charge `mobile_money_franco` + hosted checkout for XAF-no-phone and USD/EUR/CAD). Test mode only until explicit owner approval for live mode.
- **Schema Option A:** `profiles` (`has_unique_bank`, `speaking_credits_cached`), `payment_intents` (`flw_ref`, `flw_transaction_id` NULL until verification, `ux_pending_intent`), `credit_batches`, `credit_ledger` (`UNIQUE (user_id, reference_id, reason)`), `speaking_attempts` (`attempt_id` PK generated by client), `flutterwave_webhook_events`, `refund_requests`, `profile_creation_failures`, `test_attempts`.
- **Core Listening / Reading / Writing:** Stay FREE forever. No subscriptions.
- **Refunds:** Full refunds only, provider-first via `refund_requests`.

## 8. Still TODO (Next Steps)

1. **Place & Apply Migration:** Obtain `supabase/migrations/20261215_task_d_v155_v156.sql` verbatim, place it at `supabase/migrations/20261215_task_d_v155_v156.sql`, and run it in Supabase SQL Editor (never `supabase db push`). Verify all tables and RPCs (`fulfill_verified_payment`, `consume_speaking_credit`, `restore_evaluation_credit`, `expire_credit_batches`, `expire_pending_intents`) with `GRANT TO service_role` only.
2. **Environment Variables:** Add real keys manually in `.env.local` (for local testing) and Vercel dashboard (never paste in chat): `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ORIGIN`.
3. **Test-Mode Manual Checklist (do NOT enable live mode):**
   - XAF MTN pending -> switch to Orange after 30s (old expires, new created, no 60-min lockout)
   - Hosted checkout -> verify completed
   - Webhook duplicate -> 200; webhook in-progress duplicate -> 202; webhook bad signature -> 401
   - Evaluate with same `attemptId` + different prompt -> 409; evaluate retry within 45s -> 202; evaluate fail -> credit restored
   - Banner 9 states verified (`idle`, `verifying`, `completed`, `delayed`, `cancelled`, `failed`, `fraud_flagged`, `expired`, `late_payment`)
4. **Scheduled Jobs (`pg_cron`):** Configure `pg_cron` in Supabase SQL Editor to schedule `expire_credit_batches()` (hourly) and `expire_pending_intents()` (plus webhook claim recovery).
5. **Live Mode Approval:** Keep Flutterwave in test mode until explicit owner approval for live mode.
