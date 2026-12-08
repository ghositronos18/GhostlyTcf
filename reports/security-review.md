# GhostlyTCF — Security Review & Threat Model

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Source PRD:** [GhostlyTCF-PRD-reviewed.md](../GhostlyTCF-PRD-reviewed.md) (v1.1)

---

## 1. Threat Surface Overview

GhostlyTCF handles three high-value attack surfaces:
1. **Paid & Protected Intellectual Property:** Unique Questions bank (`3,000 XAF`), unpublished/hidden exam answer keys, transcripts, and explanations.
2. **Financial & Credit Accounting:** Flutterwave XAF payments (`MTN`, `ORANGEMONEY`, `card`), one-time entitlements, and prepaid AI Speaking credits.
3. **Third-Party AI Compute & User Media:** Google Gemini API key (`GEMINI_API_KEY`) and student voice recordings.

---

## 2. Critical Security Controls & Mitigations

### 2.1 Secret & Key Isolation
- **Strict Server-Only Secrets:** `SUPABASE_SECRET_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_SECRET_HASH`, `GEMINI_API_KEY`, `GUEST_SESSION_HMAC_SECRET`, and `R2_SECRET_ACCESS_KEY` must **never** carry the `NEXT_PUBLIC_` prefix and must reside in runtime environment secrets (`.env.local` gitignored).
- **Build-Time Guard:** Add a CI check (`grep`/AST scan or `rea audit_release_exposure`) verifying none of the secret names or prefixes (`FLWSECK`, `AIza`, `sb_secret_`) appear inside `.next/static/` or client bundles.
- **Separate Supabase Clients:**
  - `createServerUserClient()` uses `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` + user cookies (subject to RLS).
  - `createAdminClient()` uses `SUPABASE_SECRET_KEY` (bypasses RLS; imported only in server-only modules with `import "server-only"`).

### 2.2 Answer-Key & Premium Content Protection
- **Risk:** If content JSON is imported in Client Components, placed in `public/`, or stored in RLS-readable tables, any user can inspect DevTools or query Supabase REST `/rest/v1/questions` to dump all 40 tests and Unique Questions.
- **Mitigations:**
  1. Place `data/*.json` outside `public/` and enforce `import "server-only"` on all content loaders.
  2. Store canonical questions in `public.questions` with **RLS enabled and zero `SELECT` policies** for `anon` or `authenticated`.
  3. Serve pre-submission questions through `/api/tests/[testId]` and `/api/unique-questions` using explicit column projections that omit `correct_option_id`, `transcript_fr`, `translation_en`, `key_sentence`, `explanation_en`, `distractor_explanations`, and `vocabulary_json`.
  4. Enforce server-side 3-question preview (`preview_rank <= 3`) per CEFR level/module in `/api/unique-questions` and `/api/unique-questions/answer` when `entitlements` has no active `unique_bank_unlock`.

### 2.3 Supabase RLS & Privilege Escalation Prevention
- **Risk:** If `ai_token_balance`, `has_unique_unlock`, or `role` lives on `profiles` and `profiles` allows user `UPDATE`, a malicious user can send a direct Supabase client `update({ ai_token_balance: 999 })` using the public publishable key.
- **Mitigations:**
  1. Store credits in `ai_credit_balances`, entitlements in `entitlements`, and admin roles in `admin_roles` — **all read-only (`SELECT` only) for `authenticated`, zero `INSERT`/`UPDATE`/`DELETE` policies**.
  2. Restrict `profiles` `UPDATE` policy with column-level SQL privileges: `REVOKE UPDATE ON public.profiles FROM authenticated; GRANT UPDATE (phone_number, preferred_language, prep_goal) ON public.profiles TO authenticated;`
  3. Lock down all `SECURITY DEFINER` RPCs (`reserve_speaking_credit`, `complete_speaking_evaluation`, `release_speaking_credit`, `fulfill_transaction_atomic`) with `SET search_path = public, pg_temp` and `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`.
  4. Always call `supabase.auth.getUser()` on the server (never trust `getSession()` cookies without Auth server verification, and never accept `userId` from request body/params).

### 2.4 Payment & Webhook Security
- **Webhook Authenticity:**
  - Read raw request body text first.
  - Verify `verif-hash` (Flutterwave v3) or `flutterwave-signature` HMAC-SHA256 (if using v4 HMAC signing) using `crypto.timingSafeEqual` against `FLW_WEBHOOK_SECRET_HASH`.
  - Log every webhook attempt into `webhook_events` (`signature_valid = false` returned as `401`).
- **Independent Server Verification:** Never trust webhook payloads alone; always call Flutterwave's transaction verification endpoint (`GET /v3/transactions/{id}/verify`) using `FLW_SECRET_KEY` and compare `tx_ref`, `provider_transaction_id`, `amount_minor`, `currency === 'XAF'`, `status === 'successful'`, and order association.
- **Row-Locked Idempotency:** Execute fulfilment inside `fulfill_transaction_atomic` (`SELECT ... FOR UPDATE` on `transactions`). Only transitions from `pending` → `successful` grant entitlements/credits.
- **Return URL Hardening:** `/dashboard/payments/callback` ignores query parameters (`?status=successful`) as proof of payment and polls `GET /api/payments/status?tx_ref=...`.

### 2.5 AI Speaking Security & Cost DoS Prevention
- **Atomic Credit Reservation (TOCTOU Prevention):** Concurrent `POST /api/speaking/evaluate` calls with 1 credit remaining cannot double-spend because `reserve_speaking_credit` locks `ai_credit_balances` (`FOR UPDATE`) and decrements before invoking Gemini.
- **Idempotency:** Unique index `(user_id, idempotency_key)` on `speaking_attempts` ensures network retries return the existing evaluation rather than charging twice.
- **Upload & Audio Validation:**
  1. Enforce `Content-Length` / body size limit (`<= 10 MB`).
  2. Verify **magic bytes** of uploaded audio (WebM/EBML `1A 45 DF A3`, MP4/ftyp `66 74 79 70`, Ogg `4F 67 67 53`, WAV `52 49 46 46`) — do not trust `file.type` header alone.
  3. Validate `durationSeconds <= 300` (and inspect container duration header where feasible).
- **Prompt Injection & XSS Defense:**
  - Frame user audio in Gemini system instructions as untrusted student speech to be evaluated strictly against the French TCF rubric.
  - Validate Gemini response against strict Zod schema (`cefrEstimate` enum, numeric score bounds `0..5` or `0..20`, max string/array lengths).
  - Render all AI feedback strings via React JSX text nodes (never `dangerouslySetInnerHTML`) to eliminate stored XSS.

### 2.6 Guest Trial Abuse & Account Merge Integrity
- **Server-Issued Guest Cookie:** Issue an HMAC-signed HTTP-only cookie (`ghostly_guest`) mapped to `guest_sessions`.
- **Rate Limiting:** Apply IP-based sliding-window limits on `/api/guest/session` (e.g., max 5 sessions/IP/hour) and `/api/practice/answer` (max 60 req/min/IP).
- **Merge Integrity:** `POST /api/guest/merge` merges ONLY into the currently authenticated `auth.uid()`, checks `guest_progress_merges` (`UNIQUE(guest_session_id)`), and recalculates `score` strictly from server-stored answer keys (never accepting a client-computed score).

### 2.7 PWA Service Worker & Shared-Device Privacy
- **Risk:** In Cameroon, students often study on shared family phones or cybercafé browsers. If a service worker caches `/api/*` or authenticated Next.js RSC responses, User B could view User A's progress or purchase history offline.
- **Mitigations:**
  1. Service worker explicitly bypasses caching (`NetworkOnly`) for `/api/*`, `/auth/*`, `/admin/*`, and any request carrying `RSC: 1` or `Next-Router-State-Tree` headers.
  2. Set `Cache-Control: private, no-store, max-age=0` on all authenticated API responses and dashboard SSR responses.
  3. Sign-out clears `localStorage` guest/UI cache and sends a `CLEAR_USER_CACHE` message to the active service worker.

### 2.8 HTTP Security Headers & CSRF
- Set via `next.config.ts` / middleware:
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), geolocation=(), microphone=(self)` (microphone allowed only on own origin for Speaking)
  - `Content-Security-Policy` restricting `script-src`, `connect-src` (own origin, Supabase URL, R2 audio CDN), and `media-src` (`self`, R2 audio CDN, `blob:` for playback of recorded `MediaRecorder` blobs).
- Enforce `Origin` == `APP_URL` verification on all state-changing API routes (except `/api/webhooks/flutterwave`).

---

## 3. Pre-Release Security Verification Checklist

| # | Check | Verification Method |
|---|---|---|
| 1 | `anon` / `authenticated` cannot query `questions` or `writing_prompts` via Supabase REST | Automated RLS integration test |
| 2 | Authenticated User A cannot read/delete User B's `test_attempts`, `speaking_attempts`, `orders`, `entitlements` | Automated RLS cross-tenant integration test |
| 3 | Client bundle inspection shows zero `SUPABASE_SECRET_KEY`, `FLW_SECRET_KEY`, `GEMINI_API_KEY` | CI bundle grep + `rea audit_release_exposure` |
| 4 | Parallel 5x `POST /api/speaking/evaluate` with 1 credit succeeds once and returns `402` four times | Concurrency integration test |
| 5 | Forged webhook or mismatched `amount_minor` / `currency` returns `401`/`400` and grants zero entitlements | Payment integration test |
| 6 | Duplicate valid webhook calls fulfill exactly once | Idempotency integration test |
| 7 | Service worker never caches `/api/*` or authenticated dashboard responses | Playwright PWA cache audit |
