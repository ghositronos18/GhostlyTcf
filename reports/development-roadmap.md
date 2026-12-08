# GhostlyTCF — Development Roadmap & Agent Responsibilities

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Source PRD:** [GhostlyTCF-PRD-reviewed.md](../GhostlyTCF-PRD-reviewed.md) (v1.1)

---

## 1. Phased Implementation Plan

### Phase 1 — Foundation, Database & Auth
- **Objectives:** Initialize Next.js App Router project, configure strict TypeScript + Tailwind dark-first UI system, establish Supabase PostgreSQL migrations + RLS, and implement email/password + Google OAuth authentication.
- **Required Features:** Project scaffold, theme toggle (dark default / light), responsive app shell, `/signin`, `/reset-password`, `/api/auth/callback`, `/api/health`, Supabase migrations (`profiles`, `admin_roles`, `ai_credit_balances`, `content_versions`, `tests`, `questions`, `writing_prompts`, `speaking_prompts`, `test_attempts`, `bookmarks`, `guest_sessions`, `guest_progress_merges`, `speaking_attempts`, `products`, `orders`, `transactions`, `entitlements`, `ai_credit_ledger`, `webhook_events`, `audit_logs`), RLS policies, and custom SMTP email configuration.
- **Dependencies:** Owner approval of architecture & decisions; Supabase project + Google OAuth credentials + Resend/Brevo SMTP keys.
- **Files / Modules Affected:** `package.json`, `next.config.ts`, `tsconfig.json`, `src/app/layout.tsx`, `src/app/globals.css`, `src/lib/supabase/*`, `src/middleware.ts`, `supabase/migrations/*.sql`, `src/app/(auth)/*`, `src/app/(app)/dashboard/page.tsx`.
- **Acceptance Criteria:** Users can sign up, verify email, sign in/out, reset password, and connect Google OAuth; unauthenticated users cannot access `/dashboard`; RLS blocks cross-user reads and direct `questions` reads.
- **Tests Required:** Unit (env/config validation), Integration (Supabase auth + RLS allow/deny matrix for `anon`, user A, user B, and `admin_roles`).
- **Risks:** Supabase built-in SMTP 2/hr limit breaking verification during QA → mitigate by configuring Resend/Brevo custom SMTP in Phase 1.

### Phase 2 — Content Pipeline & Core Free Practice (Listening, Reading, Writing)
- **Objectives:** Build Zod-validated content import workflow and deliver unlimited free Listening, Reading, and Writing practice with server-side answer-key protection.
- **Required Features:** `data/*.json` Zod schemas + `scripts/import-content.ts` CLI seeder; R2/CDN audio streaming setup; Listening module (`0.75x`/`1x`/`1.25x` playback speed, progress bar, Q-nav, single-question submit + reveal with FR transcript, EN translation, key sentence, distractors, vocabulary); Reading module (desktop split-screen / mobile stacked); Writing library (Tâche 1/2/3 tabs, category filter, search, word count, guidance, phrases, collapsible model answer labeled as example, cloud bookmarks); `test_attempts` history & progress dashboard.
- **Dependencies:** Phase 1 complete; initial authored/licensed TCF Canada JSON content + audio assets uploaded to Cloudflare R2.
- **Files / Modules Affected:** `data/*.json`, `scripts/import-content.ts`, `src/lib/content/*`, `src/app/api/tests/*`, `src/app/api/practice/*`, `src/app/api/writing/*`, `src/app/api/bookmarks/*`, `src/app/api/attempts/*`, `src/components/practice/*`, `src/components/writing/*`.
- **Acceptance Criteria:** Answer keys/transcripts/explanations are absent from network payloads before submission; explanations appear immediately after submit; Reading uses split-screen on desktop and stacked on mobile; Writing bookmarks persist across logins; all core modules remain free without subscription.
- **Tests Required:** Unit (Zod content validation, score calculation), Integration (answer-reveal isolation, attempt persistence, bookmark CRUD), E2E (complete Listening/Reading/Writing flows).
- **Risks:** Large audio files exhausting bandwidth or failing on 3G → mitigate via 48–64 kbps Opus/MP3 encoding on Cloudflare R2 with HTTP Range support.

### Phase 3 — Guest Trial & Idempotent Account Merge
- **Objectives:** Enable frictionless 1-session guest trial (or 3 Writing prompts) with temporary `localStorage` + signed server guest cookie, gate modal, and tamper-proof idempotent account merge.
- **Required Features:** `POST /api/guest/session`, `GET /api/guest/status`, guest quota enforcement on `/api/practice/*` and `/api/writing/prompts`, `GuestGateModal` (*"Create a Free Account to Continue & Save Your Progress."*), and `POST /api/guest/merge`.
- **Dependencies:** Phase 2 practice endpoints.
- **Files / Modules Affected:** `src/lib/security/guest-cookie.ts`, `src/app/api/guest/*`, `src/components/practice/GuestGateModal.tsx`, `src/lib/guest/local-storage.ts`.
- **Acceptance Criteria:** Guest completes exactly 1 Listening/Reading session or views 3 Writing prompts; gate triggers on 2nd session/4th prompt; after sign-up, guest answers are re-scored server-side and merged exactly once (retries do not duplicate).
- **Tests Required:** Unit (guest eligibility state machine), Integration (idempotent merge, score tamper rejection, cross-user merge rejection), E2E (guest trial → gate → signup → merged attempt visible on dashboard).
- **Risks:** Guest clearing `localStorage` to bypass trial → mitigate with server-side `ghostly_guest` cookie + IP rate limiting on `/api/guest/session` and `/api/practice/answer`.

### Phase 4 — Unique Questions Drill Mode
- **Objectives:** Deliver the deduplicated, CEFR-filtered (`A1`–`C2`) Listening/Reading question drill mode with deterministic 3-question server-enforced previews per level.
- **Required Features:** Canonical deduplication rules in `scripts/import-content.ts` (`is_duplicate`, `canonical_question_id`, `duplicate_frequency`, `preview_rank`), `GET /api/unique-questions`, `POST /api/unique-questions/answer`, CEFR 3×2 grid + module filter + search UI, upgrade CTA modal.
- **Dependencies:** Phase 2 content & practice reveal engine.
- **Files / Modules Affected:** `src/app/api/unique-questions/*`, `src/app/(app)/dashboard/unique/page.tsx`, `src/components/unique/*`.
- **Acceptance Criteria:** Deduplicated view excludes duplicates; filters by Listening/Reading and A1–C2 work; free users see/submit only the 3 deterministic preview questions per level/module; non-preview questions return `403` without `unique_bank_unlock` entitlement.
- **Tests Required:** Unit (deduplication & CEFR filter logic), Integration (server-side 3-preview enforcement vs entitled access), E2E (free preview limit & locked state).
- **Risks:** Near-duplicate questions slipping through → mitigate by enforcing manual/canonical ID review in `import-content.ts` rather than naive string matching.

### Phase 5 — Flutterwave XAF Payments & Admin Ops
- **Objectives:** Implement Cameroon XAF checkout (`MTN`, `ORANGEMONEY`, `Visa/Mastercard`), webhook verification, independent Flutterwave verification, atomic fulfilment, and basic admin content/finance ops.
- **Required Features:** `products` seed (`unique_bank_unlock` 3000 XAF, `ai_token_pack_5` 1000 XAF, `ai_token_pack_15` 2500 XAF), `POST /api/payments/initiate`, `POST /api/webhooks/flutterwave`, `GET /api/payments/status`, `fulfill_transaction_atomic` RPC, `/dashboard/payments/callback`, purchase history UI, `/api/admin/*` + CLI reconciliation script (`scripts/reconcile-payments.ts`).
- **Dependencies:** Phase 1 & Phase 4; verified Flutterwave sandbox (then live Cameroon merchant eligibility).
- **Files / Modules Affected:** `src/lib/payments/*`, `src/app/api/payments/*`, `src/app/api/webhooks/flutterwave/route.ts`, `src/app/api/admin/*`, `src/app/(app)/dashboard/account/*`, `scripts/reconcile-payments.ts`.
- **Acceptance Criteria:** Server sets prices; webhook signature & Flutterwave Verify API both pass before fulfilment; duplicate webhooks grant value once; failed/cancelled payments grant zero access; return redirect never grants access from query params.
- **Tests Required:** Unit (pricing lookup, phone normalization), Integration (signature check, verify mismatch rejection, atomic fulfilment idempotency, admin credit adjustment audit log), E2E (Flutterwave test mode flows for MoMo & Card).
- **Risks:** Live Flutterwave Cameroon merchant eligibility or API parameter mismatch (`mobilemoneyxaf` vs v4 charge payload) → mitigate by validating sandbox & live merchant flags *before* starting Phase 5 code.

### Phase 6 — AI Speaking Simulator & Credit Accounting
- **Objectives:** Build Tâche 1/2/3 Speaking simulator with `MediaRecorder`, atomic credit reservation/consumption/release, Gemini multimodal audio evaluation, and privacy controls.
- **Required Features:** `SpeakingRecorder` (`MediaRecorder.isTypeSupported` for WebM/Opus & MP4), configurable `prepSeconds`/`speakSeconds` timers, credit-cost confirmation, `POST /api/speaking/evaluate`, atomic `reserve_speaking_credit` / `release_speaking_credit` RPCs, strict Zod evaluation schema, Gemini live audio smoke test (`scripts/verify-gemini-audio.ts`), speaking history & deletion path, optional 30-day R2 audio saving.
- **Dependencies:** Phase 1 & Phase 5 (credit purchases); Google Gemini API key + verified `GEMINI_MODEL`.
- **Files / Modules Affected:** `src/lib/ai/*`, `src/lib/security/audio-validation.ts`, `src/app/api/speaking/*`, `src/components/speaking/*`, `scripts/verify-gemini-audio.ts`.
- **Acceptance Criteria:** Concurrent requests with 1 credit never double-spend or produce negative balance; failed Gemini calls release reserved credit; empty/invalid audio fails gracefully with credit refund; raw audio deleted immediately unless user opts in; UI clearly states AI estimate is not an official TCF result.
- **Tests Required:** Unit (Zod evaluation schema, magic-byte validation), Integration (parallel credit race test, failure refund, idempotency key replay, live Gemini smoke test), E2E (record/upload → evaluation → history & delete).
- **Risks:** Browser codec differences (iOS Safari produces MP4/AAC, Chrome produces WebM/Opus) → mitigate by probing `MediaRecorder.isTypeSupported` dynamically and accepting both in Gemini + magic-byte validator.

### Phase 7 — PWA, Offline Safety & Accessibility Polish
- **Objectives:** Complete installable PWA experience, safe caching rules, mobile/3G performance tuning, and WCAG 2.1 AA accessibility review.
- **Required Features:** `src/app/manifest.ts`, `public/icons/*`, `public/sw.js` (app shell caching, `/offline` page, strict `NetworkOnly` for `/api/*` & authenticated RSC, cache versioning), Android `beforeinstallprompt` banner + iOS Safari A2HS guide, keyboard navigation & ARIA audit, Dark/Light contrast verification.
- **Dependencies:** Phases 2–6 UI routes complete.
- **Files / Modules Affected:** `src/app/manifest.ts`, `public/sw.js`, `public/icons/*`, `src/app/offline/page.tsx`, `src/components/pwa/*`.
- **Acceptance Criteria:** Lighthouse PWA installability passes; offline fallback works; zero authenticated API responses appear in CacheStorage; keyboard & screen-reader controls pass on AudioPlayer, Reading split-screen, Writing tabs, and Speaking recorder.
- **Tests Required:** E2E (Playwright service worker cache isolation test, offline fallback, install banner dismissal persistence, Dark/Light theme toggle).
- **Risks:** Service worker caching stale auth/API state on shared devices → mitigate with strict URL allowlist + `CLEAR_USER_CACHE` on logout.

### Phase 8 — QA, Security Hardening & Production Release
- **Objectives:** Execute full test suite, verify backups/restoration, run security & release exposure audits, configure production monitoring, and deploy upon explicit owner approval.
- **Required Features:** Full regression suite, Supabase backup/restore drill, Sentry + structured error logging, deployment & rollback runbook, production environment verification.
- **Dependencies:** Phases 1–7 complete; all QA & Security sign-offs issued.
- **Files / Modules Affected:** `docs/deployment-runbook.md`, `.github/workflows/ci.yml`, `reports/qa-signoff.md`, `reports/security-signoff.md`.
- **Acceptance Criteria:** All 25 PRD §17 DoD items verified; UI/UX `APPROVED` report; QA verification report; zero unresolved Critical/High security findings; explicit owner approval to deploy.
- **Tests Required:** Full Unit + Integration + E2E + Concurrency + RLS + Security Exposure Audit.
- **Risks:** Hosting commercial ToS mismatch or missing prod env vars → mitigate by deploying to commercial-friendly Cloudflare Workers/OpenNext (or approved Node host) with pre-flight env validation script.

---

## 2. Agent Responsibilities (Existing OpenCode, Antigravity & REA Tools Only)

To avoid inventing non-existent agent identities, below is the exact mapping of project roles to **existing configured agents and tools** verified in this environment:
- **OpenCode CLI Agents** (observed via `opencode debug agents`):
  - `plan` (read-only planning & architecture)
  - `explore` (fast read-only codebase search/exploration)
  - `build` (default primary execution agent — code editing, migrations, tests, builds)
  - `general` (subagent for parallel multi-step research/execution tasks)
- **Antigravity Subagents** (available in this session):
  - `self`, `research`, `browser`, `image-generator`
- **REA (`rea-agents` v6.8.0) MCP Capabilities:**
  - Browser & UI verification: `capture_browser_scenario`, `inspect_web_page`, `capture_web_screenshot`, `compare_web_captures`, `inspect_web_network_capture`
  - Bundle & security exposure auditing: `analyze_web_bundle`, `audit_release_exposure`, `build_reconstruction_obligation_ledger`, `verify_reconstruction`

| Project Role | Assigned Real Agent(s) & Tools | Concrete Responsibilities |
|---|---|---|
| **Product Analyst** | OpenCode `plan` + Antigravity `research` | Audit PRD requirements, maintain acceptance criteria checklist (PRD §17), verify zero-subscription compliance, validate TCF Canada domain rules. |
| **System Architect** | OpenCode `plan` + `explore` | Define Next.js App Router architecture, server/client boundaries, PWA cache policies, and Cloudflare R2 / hosting topology. |
| **UI/UX Designer** | Antigravity `browser` + `image-generator` + OpenCode `plan` (with workspace `.agents/skills/design-system`, `ui-ux-pro-max`) | Benchmark reference UX (`https://fuck-tcf.xyz/`) via `browser` / REA `capture_browser_scenario`, design dark-first component tokens, generate PWA icons (`image-generator`), issue `APPROVED` UI/UX sign-offs. |
| **Frontend Developer** | OpenCode `build` + `general` | Implement Next.js pages, Tailwind components, AudioPlayer, Reading split-screen, Writing library, GuestGateModal, MediaRecorder UI, `manifest.ts`, and `sw.js`. |
| **Backend Developer** | OpenCode `build` + `general` | Implement Route Handlers (`/api/practice/*`, `/api/guest/*`, `/api/unique-questions/*`, `/api/admin/*`), Zod validation, server-only content loader, and distributed rate limiting. |
| **Database Engineer** | OpenCode `build` + Supabase MCP (`opencode` configured `supabase` MCP) | Author sequential SQL migrations, RLS policies, indexes, `SECURITY DEFINER` atomic RPCs (`reserve_speaking_credit`, `fulfill_transaction_atomic`), and backup/restore scripts. |
| **Payment Integration Specialist** | OpenCode `build` + `research` | Verify live Flutterwave Cameroon XAF endpoints (`MTN`, `ORANGEMONEY`, `card`), implement `/api/payments/initiate`, `/api/webhooks/flutterwave`, `/api/payments/status`, and `scripts/reconcile-payments.ts`. |
| **AI Integration Specialist** | OpenCode `build` + `research` | Benchmark `GEMINI_MODEL` via `scripts/verify-gemini-audio.ts`, implement `@google/genai` integration with Zod `responseSchema`, audio magic-byte validation, and credit release handling. |
| **QA Engineer** | OpenCode `build` + `browser` + REA `capture_browser_scenario` / `compare_web_captures` | Author Vitest unit/integration tests and Playwright E2E tests (guest gate, merge idempotency, payment mocks, concurrency credit tests, PWA offline/installability), verify all 25 DoD items. |
| **Security Reviewer** | OpenCode `plan` + `explore` + REA `audit_release_exposure` / `analyze_web_bundle` / `inspect_web_network_capture` | Audit client bundles for leaked secrets/answer keys, verify RLS isolation, test webhook spoofing & race conditions, inspect SW CacheStorage via REA browser capture, sign off critical fixes. |
