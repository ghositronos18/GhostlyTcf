# GhostlyTCF — PRD Analysis & Reference Site Benchmark

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Source PRD:** [GhostlyTCF-PRD-reviewed.md](../GhostlyTCF-PRD-reviewed.md) (v1.1)  
**Primary Reference:** https://fuck-tcf.xyz/  
**Scope:** Analysis & Planning Only (No application code written)

---

## 1. Executive Summary

GhostlyTCF is a dark-mode-first, mobile-friendly **TCF Canada examination preparation Progressive Web App (PWA)** designed around an explicit affordability mission: **no mandatory recurring subscriptions**. Visitors can complete one full practice session (or view up to three Writing prompts) as a guest before creating a free account to unlock unlimited Listening, Reading, and Writing practice with detailed post-answer explanations and cloud-synced progress. Monetization is strictly optional and transparent: a permanent one-time unlock (`3,000 XAF`) for the deduplicated, CEFR-filtered Unique Questions bank, and prepaid AI Speaking evaluation packs (`1,000 XAF` for 5 credits; `2,500 XAF` for 15 credits) paid via Cameroon Mobile Money (MTN / Orange Money) and supported Visa/Mastercard channels via Flutterwave.

Version 1.1 of the PRD already resolved major structural pitfalls from earlier drafts (Flutterwave `mobilemoneyxaf` vs `mobilemoneyfranco`, configurable Gemini model rather than hardcoded `gemini-2.5-flash`, webhook + server verification, answer-key protection, atomic AI credit reservation, and PWA service worker separation). However, deep technical review reveals **11 missing specifications**, **5 technical contradictions**, **8 critical security risks**, and **5 free-tier infrastructure bottlenecks** that must be resolved before coding begins.

---

## 2. Section-by-Section PRD Audit

| PRD Section | Strength / Alignment | Gaps, Ambiguities & Risks Identified |
|---|---|---|
| **§0 Review Summary & §1 Goal/Mission** | Clear anti-subscription promise; explicit provider verification warning; TCF Canada MVP focus. | Must ensure hosting tier terms allow commercial monetization (Vercel Hobby prohibits commercial use). |
| **§2 MVP Scope & Non-Goals** | Clean boundary: TEF/DELF/DALF, live conversational AI, native apps, and social feeds excluded from MVP. | "Basic administration/content workflow" (§2.1) conflicts with marking `admin_roles`, `content_versions`, and `audit_logs` as "optional" in §10.11. |
| **§3 Target Users & Journeys** | Well-defined journeys for Guest, Free Student, Unique Questions buyer, and AI Speaking buyer. | Unclear whether "three preview questions per CEFR level" (§3.3/§7.3) means 3 per level *per module* (36 total) or 3 per level *combined* (18 total). |
| **§4 Tech Stack** | Next.js App Router + strict TS + Tailwind + Supabase + Flutterwave + `@google/genai` + `MediaRecorder` is cohesive. | Missing: distributed rate-limit store, custom SMTP email provider, audio CDN/object storage separation (R2 vs Supabase Storage), and exact Next.js/React versions. |
| **§5 Functional Requirements** | Strong server-side answer-key protection rules (§5.1/§5.2) and idempotent guest merge (§5.4). | Missing: Writing `bookmarks` table marked optional in §10.11; test draft resume behavior mid-session; audio seek/replay exam rules; self-service account deletion retention rules for financial records. |
| **§6 PWA Requirements** | Explicitly separates `app/manifest.ts` from service worker, install UX, and cache safety. | Must mandate `NetworkOnly` / non-caching for authenticated APIs and RSC payloads to prevent shared-device data leaks in cybercafés/family devices. |
| **§7 Unique Questions** | Canonical ID deduplication + server-enforced 3-question preview + permanent entitlement table. | Must specify deterministic preview selection (e.g., `preview_order` or lowest canonical ID) so users cannot cycle through paid questions via refresh/pagination. |
| **§8 AI Speaking Tutor** | Atomic credit reservation/consume/release + Zod output validation + privacy notice. | Missing: official TCF Canada Tâche 1/2/3 `prepSeconds` and `speakSeconds` defaults; max audio file size & duration bounds; flat vs tiered credit cost; raw audio auto-deletion mechanism. |
| **§9 Payments & Monetisation** | Server-side XAF pricing catalogue, Flutterwave verify-after-webhook, and idempotent fulfilment. | Card vs MoMo flows differ (Standard/Inline redirect vs Direct Charge v3/v4 MoMo push). Must reconcile `pending` transactions via polling/cron when webhooks fail or delay. |
| **§10 Database Design** | Huge improvement over 4-table draft; includes `orders`, `transactions`, `entitlements`, `ai_credit_ledger`. | `profiles.ai_token_balance` creates RLS escalation hazard if `profiles` is user-updatable; `writing_bookmarks`, `admin_roles`, `audit_logs`, `webhook_events`, `content_versions` must be required, not optional. |
| **§11 Security & Access Control** | Clear secret separation, RLS rules, and server-derived `user_id`. | Missing: CAPTCHA/Turnstile or rate limiting on auth & guest endpoints; MIME magic-byte audio validation; XSS sanitization of AI output; CSRF/Origin checks on route handlers. |
| **§12 Admin & Content Ops** | Recognizes need for reproducible CLI/admin workflow for content, pricing, reconciliation, credits. | Contradicts §4.4 static JSON files if runtime publish/unpublish and duplicate flagging are expected without redeployment. |
| **§13–§18 Quality, Analytics, Testing, Phases** | Comprehensive 25-point DoD, privacy-conscious metrics, clear 8-phase delivery plan. | Lacks explicit database backup/restore verification runbook for Supabase Free tier (which lacks Point-in-Time Recovery) and observability stack selection (Sentry free tier / structured logs). |

---

## 3. Reference Website Analysis (`https://fuck-tcf.xyz/`)

Observed via live browser inspection (REA `capture_browser_scenario` + headless Chromium UX walkthrough on 7 December 2026). Used strictly as a **functional and UX benchmark** without copying proprietary code or content.

### 3.1 Information Architecture & Navigation
- **Observed Public Routes:**
  - `/` (`fuck-tcf: Free TCF Canada Test Prep`) — Long-form landing page with `#hero`, `#features`, `#manifesto`, and `#pricing` anchor sections.
  - `/signin` (`Sign In | fuck-tcf`) — Unified passwordless sign-in / sign-up screen (`Continue with Google` + email magic link).
- **Observed Gated Routes:** `/dashboard`, `/dashboard/listening`, `/dashboard/reading`, `/dashboard/writing`, `/dashboard/speaking` return an initial shell and redirect client-side to `/` when unauthenticated. `/dashboard/unique` and `/dashboard/unique-questions` returned `404` at inspection time.
- **Top Header:** Single-row sticky bar with brand link, 3 anchor links (`Features`, `Manifesto`, `Pricing` — hidden on mobile `390px`), `Sign In` CTA, and dark mode toggle button (`🌚`/`🌞`). No hamburger drawer needed on landing.

### 3.2 Module UX Patterns Observed (from Public Feature Previews)
1. **Listening (`FREE FOREVER`):**
   - Header displays centered question counter (`Q9/39`), CEFR level pill (`B1`), and cross-test frequency badge (`shows up in 3 tests`).
   - Clean audio player bar inside a rounded container (play/pause, elapsed/total `0:38 / 0:51`, scrubbable progress bar, volume, overflow menu).
   - Four stacked full-width bordered choice cards (`A.`, `B.`, `C.`, `D.`) with active selection border and full-width primary `Check answer` button.
   - Post-answer explanation engine: French transcript, English translation, key sentence highlight, why-right/why-wrong distractor breakdown, and key vocabulary.
2. **Reading (`FREE FOREVER`):**
   - Centered `Q35/39` header, warm neutral-tinted rounded passage box above the question prompt and stacked `A.`–`D.` choice cards (GhostlyTCF improves desktop ergonomics with split-screen passage + questions per PRD §5.2).
3. **Writing (`FREE FOREVER`):**
   - Minimal header (`← Dashboard`), French section title (`Expression écrite`), subtitle count (`Tâche 1, 2 & 3`), horizontal filter pills (`tout`, `tâche 1`, `tâche 2`, `tâche 3`), category `<select>` dropdown (`Toutes les catégories`), and expandable topic cards showing `TÂCHE <N>` badge, category label, French prompt title/subtitle, and `+` expand toggle for sample responses.
4. **Unique Questions (`ONE-TIME UNLOCK`):**
   - Header (`Unique Listening — no repeated questions · pick a level to practice`) above a 3×2 grid of color-coded CEFR cards (`A1`–`C2`) showing level label and question count.
   - Radical price transparency copy explaining why deduplication is a one-time unlock while core practice stays free.
5. **Speaking (`COMING SOON`):**
   - Centered countdown timer (`3:27`), linear progress bar, pulsing red microphone status indicator (`Enregistrement en cours...`), `Arrêter` stop button, and an expandable `"What am I paying for here: full transparency ↓"` callout explaining pass-through AI costs.

### 3.3 Key UX Differentiators for GhostlyTCF
| Area | `fuck-tcf.xyz` Observation | GhostlyTCF PRD Requirement / Opportunity |
|---|---|---|
| **Guest Experience** | Hard auth wall; `/dashboard/*` redirects immediately to `/`. | **1 free guest session** (Listening or Reading) or **3 Writing prompts** in `localStorage` + seamless merge on signup. |
| **Theme Default** | Light mode default with dark mode toggle. | **Dark mode default** with Light mode toggle (better mobile OLED battery & night study ergonomics). |
| **Reading Layout** | Single-column in preview. | **Split-screen on desktop** (sticky passage left, questions right) and stacked on mobile. |
| **Auth Flow** | Passwordless magic link + Google OAuth. | Email/password + password reset + Google OAuth (per PRD §4.3/§5.5; magic link can be evaluated as an optional enhancement). |
| **Local Market Payments** | US dollar comparisons (`$30/mo`), international focus. | **Cameroon XAF native**: MTN Mobile Money, Orange Money, plus Visa/Mastercard via Flutterwave. |

---

## 4. Missing Requirements & Specifications to Resolve

1. **Audio Asset Hosting & Delivery Pipeline:** Specify where static Listening test audio files live (Cloudflare R2 public/signed CDN vs Supabase Storage) and audio format/bitrate target (e.g., 48–64 kbps Opus/MP3) for 3G/4G Cameroon mobile networks.
2. **Official TCF Canada Speaking Timers & Upload Limits:** PRD §8.1 references `prepSeconds` and `speakSeconds` without concrete values. Recommended defaults matching official TCF Canada *Expression Orale*:
   - **Tâche 1** (Entretien dirigé): `prepSeconds: 0`, `speakSeconds: 120` (2 min)
   - **Tâche 2** (Exercice en interaction): `prepSeconds: 120` (2 min), `speakSeconds: 210` (3 min 30 s)
   - **Tâche 3** (Expression d'un point de vue): `prepSeconds: 0`, `speakSeconds: 270` (4 min 30 s)
   - **Upload Bounds:** `MAX_AUDIO_DURATION_SECONDS = 300`, `MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024` (10 MB; 4.5 min Opus @ 32–64 kbps is only 1.1–2.2 MB).
3. **Unique Questions Preview Boundary:** Define whether free users get **3 preview questions per CEFR level per module** (18 Listening + 18 Reading = 36 total) or 18 combined, and pin preview selection deterministically via `is_preview = true` / `preview_rank <= 3` so pagination cannot leak paid questions.
4. **Mid-Test Persistence & Resume:** Clarify whether an authenticated student leaving Listening/Reading at Q15/39 loses progress or resumes from a draft `in_progress` attempt. Recommended: save draft answers locally (`sessionStorage` / IndexedDB) or via `status = 'in_progress' | 'completed'` in `test_attempts`, counting completion only on final submit.
5. **Email Delivery Provider:** Define custom SMTP (Resend Free: 100/day, 3,000/mo, or Brevo Free: 300/day) for Supabase Auth verification and password reset emails, because Supabase's built-in SMTP is limited to 2–4 emails/hour.
6. **Distributed Rate Limiting:** Specify a serverless-safe rate limiter (Upstash Redis free tier: 500k commands/mo, or Supabase Postgres RPC rate-limit table) for auth, guest sessions, payment initiation, and AI evaluation.
7. **Account Deletion & Financial Retention Policy:** Define how `DELETE /api/account` handles `orders`, `transactions`, `entitlements`, and `ai_credit_ledger`. Recommended: anonymize PII (`profiles` scrubbed, `auth.users` deleted), cascade-delete learning history & audio (`test_attempts`, `speaking_attempts`, `bookmarks`), and retain anonymized/detached ledger & tax records for 5–7 years (or soft-delete + 14-day grace period).
8. **Speaking Audio Retention TTL:** Define exact retention window when user does not opt into saving audio (recommended: **immediate deletion** after Gemini evaluation) vs when user opts to save (recommended: **30-day or 90-day TTL** with explicit delete button, bounded to control storage costs).
9. **Observability & Error Monitoring:** Define error tracking (Sentry Developer Free tier: 5,000 errors/mo) and structured JSON server logging for payment and Gemini failures.
10. **Content Authoring & Licensing Provenance:** PRD §4.4 requires tracking "content version and source/licensing metadata" — ensure `content_versions` and `questions` schemas enforce `license_source` / `attribution` fields before import so proprietary third-party exam files are never ingested accidentally.
11. **Multi-Language UI Scope (`preferred_language`):** `profiles.preferred_language` defaults to `'en'`, while TCF prompts/transcripts are French with English explanations. Clarify whether MVP UI supports full `en`/`fr` i18n toggle or English UI + French exam content only.

---

## 5. Technical Contradictions Found

1. **Static JSON Files (§4.4) vs Runtime Admin Operations (§12):**
   - *Conflict:* §4.4 stores content in git-committed JSON (`data/*.json`), while §12 requires publishing/unpublishing versions, toggling `isDuplicate`, and editing CEFR labels in admin ops. Static files bundled into Next.js cannot mutate at runtime without redeploy.
   - *Resolution:* Store canonical content in Supabase PostgreSQL (`content_versions`, `tests`, `questions`, `writing_prompts`, `speaking_prompts`), populated and updated via a validated CLI seed/import script (`scripts/import-content.ts`) reading `data/*.json` AND/OR an admin server route. Lock all content tables with RLS so `anon`/`authenticated` clients cannot read answer keys directly; Next.js server routes query via `service_role` and strip answers until submission.
2. **Optional Tables (§10.11) vs Mandatory MVP Features (§5.3, §8.5, §9.6, §11.2):**
   - *Conflict:* `bookmarks`, `audit_logs`, `content_versions`, `webhook_events`, and `admin_roles` are listed under "Optional supporting tables", yet Writing bookmarks (§5.3), admin credit audit entries (§8.5), webhook deduplication (§9.6), `content_version` tracking (§10.2), and trusted admin role checks (§11.2) are mandatory PRD requirements.
   - *Resolution:* Promote all 5 tables into core MVP database migrations.
3. **Server-Side Answer Protection (§5.1) vs Client `localStorage` Guest Validation (§5.4):**
   - *Conflict:* Guests must not receive correct answers before submitting, yet §5.4 says guest progress lives in `localStorage` and the server must validate guest scores before merging. If the client doesn't know answers, it cannot compute a trustworthy score; if it receives answers after each question, a user could spoof a 39/39 attempt in `localStorage` before signing up.
   - *Resolution:* Give guests a signed, HTTP-only `ghostly_guest_session` cookie (issued by `POST /api/guest/session`). When a guest submits an answer to `POST /api/practice/answer`, the server validates the guest quota, records/signs the answered question server-side (or issues a short-lived HMAC-signed attempt token), returns the explanation for that single question, and on merge (`POST /api/guest/merge`), the server recomputes the score strictly from submitted option IDs!
4. **`profiles.ai_token_balance` vs User-Editable `profiles` RLS (§10.9 & §11.2):**
   - *Conflict:* Storing `ai_token_balance` on `profiles` while allowing users to `UPDATE` their own `profiles` row risks balance tampering unless column-level grants or triggers block it.
   - *Resolution:* Move the materialized balance to a separate `ai_credit_balances` table where authenticated users only have `SELECT` (no `INSERT`/`UPDATE`/`DELETE`), updated exclusively by `SECURITY DEFINER` atomic ledger functions.
5. **Vercel-Centric Next.js Assumptions vs Commercial Free-Tier Reality:**
   - *Conflict:* Standard Next.js PWA hosting defaults to Vercel Hobby (`$0`), whose Terms of Service explicitly forbid commercial/monetized apps. Upgrading to Vercel Pro adds `$20/month` (`~12,000+ XAF/month`), eroding the low-cost mission at low initial revenue.
   - *Resolution:* Target **Cloudflare Workers / Pages via `@opennextjs/cloudflare`** (Free plan allows commercial use) or a \$5/mo VPS / Fly.io / Railway container with Caddy/Nginx + Cloudflare CDN.

---

## 6. Affordability & Business Model Verification

- **No Mandatory Subscription Preserved:** Free registration permanently grants Listening, Reading, and Writing practice + explanations + progress tracking.
- **Unit Economics Soundness:**
  - Unique Questions (`3,000 XAF` one-time): Near-zero marginal cost (~60 XAF Flutterwave MoMo fee → ~2,940 XAF net contribution).
  - AI Speaking (`1,000 XAF` / 5 credits = `200 XAF/credit`; `2,500 XAF` / 15 credits = `166.7 XAF/credit`): Even with paid-tier Gemini Flash-Lite/Flash audio processing (`~1–4 XAF` per 3-minute evaluation) and 2%–4.8% Flutterwave fees (`20–120 XAF`), gross margin remains **>85%**, comfortably funding Supabase/hosting scaling as user volume grows!
