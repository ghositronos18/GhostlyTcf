# GhostlyTCF — HANDOFF
Last updated: 2026-12-16 (Vercel 12-17s failures root-caused to `package.json`/`package-lock.json` desync; manifest aligned in one commit. Awaiting redeploy Success.)

## Project snapshot
- GhostlyTCF / Ghostly TCF — TCF Canada exam prep, Next.js PWA (installable web app), English + French.
- Independent practice platform, NOT affiliated with France Éducation international. Original questions only. All Rights Reserved licence.
- Deployed: https://ghostly-tcf.vercel.app/
- GitHub: ghositronos18/GhostlyTcf — branch `main`
- Local: C:\Users\Yeuh1\Documents\GhostlyTcf
- Budget: $0. Free-tier tools/agents only. Latest stable only. No deprecated APIs.

## Standing rules — do not break
- Never run `supabase db push`. SQL Editor only for migrations.
- Migrations: additive only.
- Never commit: MP3s, script1.txt, script2.txt, `.env.local`, secrets / keys / tokens.
- Never paste keys, `.env.local`, Gmail, passwords, tokens in chat. Use placeholders:
  `[FLW_SECRET_KEY]`, `[FLW_WEBHOOK_HASH]`, `[GEMINI_API_KEY]`, `[APP_ORIGIN]`, `[BUSINESS_COUNTRY]`, `[SUPPORT_EMAIL]`
- Core Listening, Reading, Writing stay free. No subscriptions unless a new spec locks it.
- Every session must leave an updated handoff md file for the next AI.
- PowerShell: use quoted paths for `src/app/(app)/...`. Use `git --no-pager` on Windows.
- Review workflow: two separate reviews to compare and approve (Meta AI + Claude Desktop / DeepSeek). For legal/professional files: be harsh, do NOT rewrite files, give fix lists only and quote the exact line being criticised.
- For Gemini / DeepSeek on free plan: fuse into one prompt, list only exact files to attach.
- Spec authority: v1.5.5 + v1.5.6 Patch = final. Where they conflict, v1.5.6 wins. Migration + 4 route files are AUTHORITATIVE — place verbatim, do not regenerate from scratch, do not change RPC names or logic.

## DONE — Task A: Listening audio
- 2 questions: q-list-01-01 (A2 point relais), q-list-01-02 (B1 réunion déplacée)
- Bucket `listening-audio` PRIVATE, MP3 only, 5 MB max
- MP3s: 50,976 bytes and 57,456 bytes
- Keys: `listening/q-list-01-01-2026.12.07-starter.mp3`, `listening/q-list-01-02-2026.12.07-starter.mp3`
- Both published via admin. Q1, Q2, review playback OK.
- Commit: 30c1690, pushed. Migration 009 applied.

## DONE — Task C: Writing prompt library
- Prompts: wr-t1-sample-01, wr-t2-sample-01, wr-t3-sample-01, version `2026.12.07-starter`, published, all `is_guest_preview = true`
- Writing lives in `writing_prompts`, NOT `questions`. Prompt library only in MVP.

## DONE — Writing Attempts
- One submitted attempt per prompt per version.
- Model answer gated until submit, labelled learning example.
- Progress: Submitted 1 of 3 verified live.
- Commit: ce1fc0a, pushed. Migration applied. Draft / submit / gated model answer / progress verified.

## DONE — Task D: Payments (Flutterwave) v1.5.6 — SPEC APPROVED, DO NOT RE-ASK
- User approved: v1.5.6 + prices. Do NOT ask again.
- Stripe abandoned / fully removed. Flutterwave only.
- 3 products, 4 currencies.
- Unique Bank: lifetime. AI packs: credits with 12-month per-batch expiry, FIFO, buying does NOT extend old batches. Credits finish by use OR expiry.
- AI packs are AI Speaking credits.

### Task D prices (LOCKED — do not change)
| Product | XAF | USD | EUR | CAD |
|---|---|---|---|---|
| unique_bank_unlock | 8000 | 14 | 13 | 19 |
| ai_token_pack_5 | 2500 | 5 | 5 | 7 |
| ai_token_pack_15 | 6500 | 12 | 11 | 16 |

### Task D code — DONE (Antigravity run)
- Commit: dc3dd38, pushed. 24 files, +2794 / -43.
- Stripe deleted: `src/app/api/payments/initiate/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/lib/payments/config.ts`, `errors.ts`, `gateway.ts`, `service.ts`, `store.ts`, `stripe.ts`, `supabase-store.ts`, `supabase/migrations/202612140001_task_d_payments.sql`, `docs/Task-D-Payments-Unique-Questions.md`
- package.json: removed `stripe`, added `@google/genai` (^3.9.0), lockfile updated.
- 4 routes:
  - POST `/api/payments/checkout` — `src/app/api/payments/checkout/route.ts`
  - POST `/api/payments/verify` — `src/app/api/payments/verify/route.ts`
  - POST `/api/webhooks/flutterwave` — `src/app/api/webhooks/flutterwave/route.ts`
  - POST `/api/speaking/evaluate` — `src/app/api/speaking/evaluate/route.ts`
- Libs: `supabase-admin.ts` (service_role / fallback SUPABASE_SECRET_KEY), `supabase-server.ts` (anon / publishable fallback), `payments-catalog.ts` (locked catalog), `speaking.ts` (prompt loader)
- UI: `PaymentStatusBanner.tsx` (EXACT 9-state union: idle | verifying | completed | delayed | cancelled | failed | fraud_flagged | expired | late_payment. Polls verify every 3s, 60s delayed threshold, stops on terminal. failed != cancelled.), `FlutterwaveCheckout.tsx` (XAF MTN/Orange direct charge `^237[67]\d{8}$`, hosted fallback), `DashboardBillingSection.tsx`, `SpeakingEvaluator.tsx` (client UUID v4 attemptId, 202 45s retry, 409 new UUID, 402 Buy Credits)
- Known deviation from verbatim (allowed, identical runtime): `verify/route.ts` — `batches[0].expires_at` -> `batches[0]?.expires_at ?? null` for `noUncheckedIndexedAccess`. RPCs/logic untouched.

### Task D verification — Antigravity run
- `npm run typecheck`: PASSED (exit 0)
- `npm run build`: PASSED (exit 0, all routes compiled)
- `npm test`: PASSED (27 test files, 269 tests)
- Stripe grep: 0 matches in `src/`, `package.json`, `.env.example`, `docs/Task-D*`. 1 match in handoff only ("Stripe removed in v1.5.6, replaced by Flutterwave.")

### Task D DB — DONE + VERIFIED 2026-12-15
- Migration file: `supabase/migrations/20261215_task_d_v155_v156.sql`
- Migration commit: 4f1acb0, pushed.
- Fix commit: **333d63c, pushed 2026-12-15** — 9 insertions, 2 deletions. Fix: add `is_unique` to EXISTING `test_attempts` (was 42703 error), add missing `profiles` columns.
- Verification in SQL Editor (all passed): 8 tables (payment_intents, credit_batches, credit_ledger, speaking_attempts, flutterwave_webhook_events, test_attempts, refund_requests, profile_creation_failures), 5 RPCs (fulfill_verified_payment, consume_speaking_credit, restore_evaluation_credit, expire_credit_batches, expire_pending_intents), `test_attempts.is_unique` exists.
- Payment_intents: `flw_ref`, `flw_transaction_id` nullable + unique partial index, `ux_pending_intent`. Credit_ledger: UNIQUE (user_id, reference_id, reason). Speaking_attempts: attempt_id PK, processing_started_at. RPCs: EXECUTE service_role only.

## DONE — Task D approved fixes commit 1cf0fcb (2026-12-15)
- Commit: **1cf0fcb** — 7 files, +19 / -16. Approved fixes ONLY. Unrelated pre-existing working-tree changes left unstaged/untouched — do NOT commit them in this commit.
- 1.1 webhook eventId: `let eventId: string | null = claimed?.id ?? null;` before `if (claimErr)`, `eventId = existing.id;` after `if (!existing)` guard, deleted old line 77 `const eventId = claimed?.id ?? null;`
- 1.2 retry counter: verify-failure update changed from `{ processing_status: "failed", retry_count: 1 }` to `{ processing_status: "failed" }` — increment preserved.
- 1.5 copy: replaced all `"Buy more, last longer — credits expire 12 months after purchase, buying more extends time."` with `"Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits."` in `payments-catalog.ts:39,49`, `loader.ts:31,41`, `SpeakingEvaluator.tsx:315-316`, `dashboard/page.tsx:119`, `dashboard/speaking/page.tsx:29-30`. Grep old tagline in `src/`: 0 matches. Prices/credits/logic unchanged.
- 1.6 `.env.example`: `SUPABASE_SECRET_KEY=sb_secret_placeholder` -> `SUPABASE_SERVICE_ROLE_KEY=[SUPABASE_SERVICE_ROLE_KEY]`, `APP_URL` -> `APP_ORIGIN=http://localhost:3000` + comment `Production: APP_ORIGIN=https://ghostly-tcf.vercel.app (NO trailing slash)`, `FLW_SECRET_KEY=` -> `[FLW_SECRET_KEY]`, `FLW_WEBHOOK_SECRET_HASH=` -> `FLW_WEBHOOK_HASH=[FLW_WEBHOOK_HASH]`, `GEMINI_API_KEY=` -> `[GEMINI_API_KEY]`. Left `GEMINI_MODEL` + all routes unchanged.
- NOT touched: 1.3 stale-claim, 1.4 expired/late_payment, evaluate/route.ts, RPCs, migration, prices, GEMINI_MODEL, lint files in 1.8.
- Pushed: `1cf0fcb` -> `origin/main`. Handoff updated + committed as `304ba42`, pushed to `origin/main`.
- Production health check: `https://ghostly-tcf.vercel.app/api/health` -> `ok: true`, `mode: "supabase"`, `dbConnected: true`.
- IMPORTANT — GET /api/webhooks/flutterwave -> 404 is EXPECTED, NOT a bug. Webhook route implements POST only. Opening it in a browser sends GET, Next.js App Router returns 404 when no GET handler exists. Flutterwave sends POST, not GET. Do NOT test webhook by browsing to it. Test with POST (see Step 1 below). POST returning 404 would be a real problem (route missing / deploy stale). GET 404 is correct.
- Env status reported 2026-12-15 (names only, values never read/printed): Local `.env.local` — `FLW_SECRET_KEY` MISSING, `FLW_WEBHOOK_HASH` MISSING, `GEMINI_API_KEY` MISSING, `APP_ORIGIN` MISSING, `SUPABASE_SERVICE_ROLE_KEY` MISSING but `SUPABASE_SECRET_KEY` fallback SET, `NEXT_PUBLIC_SUPABASE_URL` SET, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` SET. Vercel env NOT verified — Vercel MCP returned 403 forbidden for scope `epoh-james-projects`. Do NOT treat Vercel env as verified.
- Verification after fix: typecheck PASSED, build PASSED (incl. `/api/webhooks/flutterwave`), tests PASSED (27 files, 269 tests), eslint exit 1 still **7 errors / 2 warnings**, no new errors. Lint does NOT pass.

## DEEPSEEK REVIEW 2026-12-15 — COMPARISON + DECISIONS (do not re-litigate, apply decisions below)
DeepSeek reviewed without editing files. Fix list only. My comparison:

| # | Finding | Verdict | Action |
|---|---|---|---|
| 1.1 | Webhook loses `eventId` on re-claim (flutterwave/route.ts:77 `const eventId = claimed?.id ?? null;`) — later updates skipped by `if (eventId)`, row stays `claimed` forever | AGREE — real blocker | APPROVED. Fix: `let eventId`, assign `eventId = existing.id` after `if (!existing)` guard, delete line 77. No RPC/logic change. |
| 1.2 | Retry counter reset to 1 on verify failure (route.ts:100 `retry_count: 1`) — never reaches 3, retried forever | AGREE — real blocker | APPROVED. Fix: remove `, retry_count: 1` from that update, preserve increment from line 69. |
| 1.3 | Stale `claimed` row has no recovery (route.ts:65 `processing_stale` 202 forever, comment says recovery will reclaim but no code does) | AGREE bug exists, HOLD on fix | DO NOT auto-fix. Needs spec decision: does webhook itself reclaim stale row in same request, or is there a worker? Confirm v1.5.5/v1.5.6 webhook recovery wording first. Document manual DB recovery until decided. |
| 1.4 | `expired` early-return makes `late_payment` unreachable after `expire_pending_intents` (verify/route.ts:49) | AGREE analysis, HOLD on fix | DO NOT delete `"expired"` from line 49 (unpaid expired would fall through to Flutterwave verify and return `pending`). Needs spec decision: expired-wins vs late_payment-wins. Keep current behaviour, correct checklist/UI expectation until decided. |
| 1.5 | Catalog tagline contradicts FIFO non-extension (payments-catalog.ts:39,49 "buying more extends time") | AGREE — copy only | APPROVED copy-only. Replace with: "Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits." Same copy duplicated in `src/lib/content/loader.ts:31,41`, `SpeakingEvaluator.tsx:315-316`, `dashboard/page.tsx:119`, `dashboard/speaking/page.tsx:29-30` — update copy strings only, same commit. |
| 1.6 | `.env.example` uses keys routes do NOT read: `FLW_WEBHOOK_SECRET_HASH` vs `FLW_WEBHOOK_HASH`, `APP_URL` vs `APP_ORIGIN`, trailing-slash `APP_ORIGIN` -> `//dashboard` | AGREE — config blocker | APPROVED. Rename template to `FLW_WEBHOOK_HASH=[FLW_WEBHOOK_HASH]`, use `APP_ORIGIN=http://localhost:3000` in example, document prod as `APP_ORIGIN=https://ghostly-tcf.vercel.app` (NO trailing slash). Also fix placeholder mismatch: `FLW_SECRET_KEY=` / `GEMINI_API_KEY=` empty, `SUPABASE_SECRET_KEY=sb_secret_placeholder` — align template to documented placeholder names. |
| 1.7 | Handoff lint exception stale; `evaluate/route.ts` has NO `any` — actual `let feedback: SpeakingFeedback | null = null;` at line 71, typed lines 63-70. Actual lint 7 errors / 2 warnings, none in evaluate | AGREE — my handoff was stale (Antigravity reported 8/2 + `any`, DeepSeek re-ran and got 7/2 + typed feedback) | CORRECTED in this handoff. Keep `evaluate/route.ts` unchanged. Do NOT claim lint passes. |
| 1.8 | Pre-existing lint errors (7 errors / 2 warnings, none in Task D routes) | AGREE list is accurate | HOLD as separate commit, NOT in Task D fix commit. Fix later in own commit: import-content prefer-const, bulk-publish `module` -> `moduleName` (not SQL string), import `validItems: z.infer<typeof ItemSchema>[]`, ListeningRunner / WritingAttemptEditor set-state-in-effect (targeted disable or separate refactor), test file `Record<string, unknown>` / ignoreRestSiblings. Do NOT fold into Task D. |
| 1.9 | `.env.example` `GEMINI_MODEL=gemini-3.5-flash-lite` vs route hardcoded `gemini-2.5-flash` (evaluate/route.ts:77), route never reads GEMINI_MODEL | AGREE drift exists | DOC ONLY. Do NOT edit route/model without approved spec change. Align `.env.example`/handoff note: route uses `gemini-2.5-flash`, or remove unused var from template. |

### Lint — CORRECTED 2026-12-15 (supersedes Antigravity 8/2 + `any` claim)
- Actual: `npx eslint . --no-color` -> exit 1, **7 errors, 2 warnings**, 1 autofixable. None in 4 Task D routes or `payments-catalog.ts`.
- `evaluate/route.ts` is NOT a lint error. No `any` there. Keep unchanged.
- Do NOT claim lint passes. Build passes, lint does not.

### Env — CORRECTED
- CORRECT webhook URL (Test Mode): `https://ghostly-tcf.vercel.app/api/webhooks/flutterwave` — NOT `/api/payments/webhook` (no such route).
- `.env.example` currently WRONG on 2 keys (see 1.6 above). Fix template before telling anyone to copy from it.
- CONFIRMED MISSING 2026-12-15: `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `GEMINI_API_KEY`
- Already set (per user): `SUPABASE_SERVICE_ROLE_KEY`, `APP_ORIGIN`
- Still placeholders: `[BUSINESS_COUNTRY]`, `[SUPPORT_EMAIL]`
- `APP_ORIGIN` must have NO trailing slash. `APP_ORIGIN=https://ghostly-tcf.vercel.app` (prod) / `http://localhost:3000` (local). Checkout does `${appOrigin}/dashboard` — trailing slash gives `//dashboard`.

## BLOCKER — Vercel: ALL 4 recent Production deployments FAILED in 12-17s (2026-12-15)

### ROOT CAUSE (2026-12-16, evidence-based): `package.json` out of sync with `package-lock.json` — install stage dies in seconds

- `package.json` (as committed in `dc3dd38` … `304ba42`) declared `"stripe": "^23.3.0"` and did **NOT** declare `@google/genai`, while `package-lock.json` root deps declare `@google/genai ^3.9.0` and contain **no** `stripe`. `src/app/api/speaking/evaluate/route.ts` imports `@google/genai`, so the two manifests describe different dependency trees.
- Why local passes and Vercel fails: local `node_modules` still has `@google/genai` from an earlier install and `npm run build` never re-resolves the tree; a clean CI/Vercel install validates the manifest pair first. Reproduced in a clean temp copy (`npm ci`, no `node_modules`):
  - `npm error code EUSAGE`
  - ``npm error `npm ci` can only install packages when your package.json and package-lock.json are in sync``
  - `npm error Missing: stripe@23.3.0 from lock file`
  - exit code 1, fails in seconds — matching the observed 12-17s failure, incl. the docs-only `304ba42`.
- Secondary risk (not the cause of the 12-17s failure, watch if a redeploy still fails): `package.json` sets `"packageManager": "npm@12.2.1"`, outside the npm 8-11 range Vercel documents; `.nvmrc` = `24` vs `engines.node` `>=22 <27`.
- NOTE: the build log supplied on 2026-12-16 was the literal placeholder `[PASTE BUILD LOG HERE]`, so the lines above are the locally reproduced error, not a Vercel quote. Confirm against the real log before closing this blocker.
- FIX APPLIED (one commit, manifest alignment only): remove `stripe` from `package.json` dependencies (no `stripe` import remains in `src/`), add `"@google/genai": "^3.9.0"`. No route, price, RPC, migration, model (`gemini-2.5-flash`), or live-mode change. After the fix `npm ci --dry-run` on the cleaned manifest pair exits 0.

### Original failure evidence (kept for audit)
- Deployments list (screenshot 2026-12-15):
  - 304ba42 "Update handoff after Task D approved fixes (1cf0fcb)" — Error, 12s, 8h ago
  - 1cf0fcb "Task D fixes: webhook re-claim eventId, retry count, credit copy, env example" — Error, 15s, 8h ago
  - 333d63c "Fix Task D migration: add is_unique to existing test_attempts..." — Error, 12s, 21h ago
  - dcdd38 "Task D v1.5.6 Flutterwave + Stripe removed" — Error, 17s, 22h ago
- PROOF it is NOT 1cf0fcb code: 304ba42 is DOCS-ONLY (handoff md only) and still fails in 12s. Docs cannot break `npm run build`. All 4 fail in 12-17s — Next.js build normally takes far longer, so failure is EARLY (install / env validation / platform config), not a late TS/route error.
- CONSEQUENCE: Production is still serving a PRE-dcdd38 build. Task D routes (checkout / verify / webhooks/flutterwave / speaking/evaluate) are NOT live on production yet. The earlier GET /api/webhooks/flutterwave 404 is therefore expected twice over: GET is not implemented AND the route is not deployed yet. Do NOT conclude webhook is broken from production 404 until a deployment succeeds.
- Local verification for same commits passed: typecheck, build, 269 tests. Do NOT revert 1cf0fcb / dcdd38 / 333d63c.
- Next: redeploy the manifest-alignment commit. If it still fails, open that deployment -> Build Logs -> copy the FIRST red error block (file + line + message, no secrets) — that is the remaining root cause. Do NOT redeploy blindly without a log; same env fails the same way. `.env.example` is NOT read by Vercel build.

### Vercel steps for the owner (exact order)
1. Verify the manifest commit is on the branch Vercel builds (`main`), then Deployments -> latest -> **Redeploy** -> uncheck **Use existing Build Cache**.
2. Success criteria: deployment state **Ready/Success** (not Error), build log shows `Compiled successfully`, and the route table lists `ƒ /api/webhooks/flutterwave`.
3. Environment variables (Production + Preview, Test Mode values only — placeholders, never real keys in git):
   - `FLW_SECRET_KEY=[FLW_SECRET_KEY]` (Flutterwave Test secret key)
   - `FLW_WEBHOOK_HASH=[FLW_WEBHOOK_HASH]` (Flutterwave Test secret hash — NOT `FLW_WEBHOOK_SECRET_HASH`)
   - `GEMINI_API_KEY=[GEMINI_API_KEY]`
   - `APP_ORIGIN=https://ghostly-tcf.vercel.app` (NO trailing slash)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
4. Any env change requires another Redeploy before testing.
5. Confirm `GET https://ghostly-tcf.vercel.app/api/health` -> `ok: true`.

## OPEN — Task D fixes to apply
- Approved fixes DONE in 1cf0fcb (see above). Do NOT re-apply.
- Still HOLD: 1.3 stale-claim recovery, 1.4 expired/late_payment — need spec decision. 1.8 lint pre-existing — separate commit later. 1.9 GEMINI_MODEL — doc only.

## OPEN — Task D manual test-mode checklist (ADOPT DeepSeek corrected checklist, test mode only, in run order)
- Step 0 Preflight: `.env.local` + Vercel have `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH` (not SECRET_HASH), `GEMINI_API_KEY`, `APP_ORIGIN` no trailing slash, Supabase keys. Flutterwave Test Mode webhook URL = `/api/webhooks/flutterwave`. Redeploy after env changes.
- Step 1 Webhook auth negative: POST (NOT browser GET) to `/api/webhooks/flutterwave` with missing/wrong `verif-hash` -> 401, no new row, no state change. If POST returns 500 `Webhook not configured`, `FLW_WEBHOOK_HASH` is missing in Vercel (not a signature bug). If POST returns 404, deploy is stale / route missing.
- Step 2 Checkout validation + locked prices: unauth 401, unknown product/currency 400, invalid XAF phone/network 400, already-unlocked Unique Bank 409, confirm locked amounts for all product x currency.
- Step 3 XAF MTN pending -> Orange after 30s: pending + txRef + flwRef, `flw_transaction_id IS NULL`, expiry ~60min. Retry <30s -> same txRef, no new intent. Wait >=30s, retry Orange -> old marked `expired` + `completed_at`, new pending tx_ref, no 60-min lockout. Also test old-success -> `completed` on old txRef, `fraud_flagged` -> 402 no new intent.
- Step 4 Hosted checkout (USD/EUR/CAD or XAF without phone) -> redirect -> verify -> completed. Banner idle -> verifying (poll verify every 3s) -> completed, stops. Delayed after 60s. Cancelled != failed. Verify fraud_flagged / expired / late_payment mapping — record observed vs simulated. See 1.4: late_payment only reachable before expire_pending_intents runs; do NOT mark late_payment pass until spec decided.
- Step 5 Webhook 200/202 + fulfillment: valid -> 200 processed, no double credit. Repeat -> 200 duplicate, no extra credits. Rejected duplicate -> 200 duplicate_rejected. In-progress claimed <5min -> 202 processing. After 1.1/1.2 fix: failed retry_count <3 re-claimed to final state; after 3 failures -> 200 already_failed. Verify failure -> 500, failed + retry incremented. Intent not found / mismatch -> 200 rejected + reason. No row stuck in old `claimed`.
- Step 6 Speaking evaluate: 0 credits -> 402 no_credits, no attempt, no consume. Buy pack -> credits. Second pack: old batch expires_at unchanged, new batch ~12mo, nextExpiry = earliest active (FIFO). Same attemptId + same prompt <45s while processing -> 202, no second consume. Same attemptId + different prompt -> 409, UI new UUID. Reuse failed attemptId -> 409. Replay completed -> 200 cached fromCache true, no consume. Success -> 200 feedback, attempt completed, credits -1, ledger row, audio not persisted. Forced failure -> 500 "Evaluation failed. Credit restored.", restore exactly 1, idempotent, attempt not completed. Validation: bad UUID / taskType / MIME / >8MB / missing -> 400.
- Step 7 pg_cron: schedule `expire_credit_batches()` + `expire_pending_intents()` in SQL Editor only. Confirm in `cron.job`. Batch past expires_at -> expired, unused removed, cached updated, FIFO correct. Pending past expires_at -> expired. Then test payment-after-expiry, record expired vs late_payment, compare to 1.4 before marking pass.
- Step 8 Final DB/assertions: 8 tables, 5 RPCs, is_unique, indexes (ux_pending_intent, ux_flw_transaction_id, credit_ledger unique), flw_transaction_id null until verification, RPC names/logic unchanged, evaluate unchanged (line 71 typed feedback), no `/api/payments/webhook` refs, webhook URL stays `/api/webhooks/flutterwave`.

## OPEN — Task D live mode
- BLOCKED. Needs explicit owner approval. Do NOT enable live mode without it.

## NEXT after Task D
- AI Speaking, then per PRD order.
- Do NOT start AI Speaking until Task D approved fixes applied + manual checklist passes (except 1.3/1.4 spec decisions recorded).

## How to continue next session
1. Read this file.
2. Apply approved fixes only (1.1, 1.2, 1.5, 1.6) in one Task D fix commit. Do NOT apply 1.3/1.4 without spec decision. Do NOT bulk-fix 1.8 in same commit.
3. Re-run typecheck + build + tests, confirm lint still 7/2 no new errors, push.
4. Fix `.env.example` first, then set envs in `.env.local` + Vercel (test mode) + redeploy.
5. Run manual checklist above, report pass/fail per item.
6. Update this file at end of session.
