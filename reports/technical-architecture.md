# GhostlyTCF — Technical Architecture

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Source PRD:** [GhostlyTCF-PRD-reviewed.md](../GhostlyTCF-PRD-reviewed.md) (v1.1)

---

## 1. High-Level System Architecture

GhostlyTCF uses a **server-authoritative Next.js App Router monolith** backed by **Supabase (PostgreSQL + Auth)**, **Cloudflare R2** for zero-egress exam audio delivery (and optional saved speaking recordings), **Flutterwave** for Cameroon XAF Mobile Money and Card payments, and **Google Gemini (`@google/genai`)** for multimodal AI Speaking evaluation.

```mermaid
flowchart TB
    subgraph Client["Client Layer (Mobile-First PWA)"]
        UI["Next.js React UI (Dark-First / Light Toggle)"]
        SW["Service Worker (sw.js: Shell + Safe Static Cache)"]
        IDB["localStorage (Guest Trial State & UI Prefs)"]
        REC["MediaRecorder API (WebM/Opus or MP4 Capture)"]
    end

    subgraph EdgeCDN["CDN & Object Storage"]
        R2["Cloudflare R2 (Exam Audio CDN + Private Saved Recordings)"]
    end

    subgraph AppServer["Next.js App Router Server (Cloudflare Workers / Node.js)"]
        MW["Auth & Security Middleware (@supabase/ssr + Rate Limiter)"]
        API_PRAC["Practice & Reveal API (/api/practice/*, /api/writing/*)"]
        API_UNIQ["Unique Questions API (/api/unique-questions/*)"]
        API_GUEST["Guest Session & Merge API (/api/guest/*)"]
        API_SPK["AI Speaking API (/api/speaking/evaluate)"]
        API_PAY["Payment & Webhook API (/api/payments/*, /api/webhooks/flutterwave)"]
        API_ADM["Admin Ops API (/api/admin/*)"]
    end

    subgraph DataLayer["Supabase Platform"]
        AUTH["Supabase Auth (Email/Pass + Google OAuth)"]
        PG["PostgreSQL + RLS + Atomic RPCs"]
        SMTP["Custom SMTP (Resend / Brevo)"]
    end

    subgraph ExternalAPIs["External Providers"]
        FLW["Flutterwave v3/v4 API (MTN MoMo, Orange Money, Cards)"]
        GEMINI["Google Gemini API (@google/genai, GEMINI_MODEL)"]
        REDIS["Upstash Redis / Postgres Rate-Limit Store"]
    end

    UI --> MW
    SW -.->|"Cache-First Shell / Network-Only APIs"| UI
    UI -->|"Stream Static Exam Audio"| R2
    REC -->|"Multipart Audio Upload"| API_SPK

    MW --> AUTH
    API_PRAC --> PG
    API_UNIQ --> PG
    API_GUEST --> PG
    API_SPK --> PG
    API_SPK --> GEMINI
    API_SPK -.->|"Optional Opt-In Save"| R2
    API_PAY --> PG
    API_PAY --> FLW
    FLW -->|"Signed Webhook"| API_PAY
    API_ADM --> PG
    MW --> REDIS
    AUTH --> SMTP
```

### Architectural Principles
1. **Zero Client Trust:** Prices, user IDs, entitlements, credit balances, test scores, and answer keys are strictly computed or verified on the server.
2. **Server-Side Content Gatekeeper:** Questions, options, and metadata are served without `correct_option`, `transcript`, or `explanation` prior to submission. Post-submission, `/api/practice/answer` reveals only the submitted question's explanation payload.
3. **Commercial-Safe Free-First Deployment:** Designed for standard Node/Web-standard Next.js runtime so it can deploy to **Cloudflare Workers (`@opennextjs/cloudflare`)** (commercial-allowed free tier) or a containerized Node host (Fly.io / Railway / VPS) without Vercel Hobby ToS conflicts.

---

## 2. Authentication & Session Architecture

- **Provider:** Supabase Auth using `@supabase/ssr` (`createServerClient` with HTTP-only cookies in Server Components, Route Handlers, and Middleware; `createBrowserClient` strictly for client auth triggers).
- **Supported Flows:**
  1. **Email + Password:** Sign-up with email verification (via custom SMTP), Sign-in, and Forgot/Reset Password (`/auth/reset-password` PKCE flow).
  2. **Google OAuth:** PKCE callback via `GET /api/auth/callback` exchanging `code` for session cookies.
- **Identity Verification Rule:** Every protected Route Handler calls `supabase.auth.getUser()` (never `getSession()` alone on the server, as `getUser()` revalidates the JWT against Supabase Auth). Client-supplied `userId` values are ignored/rejected.
- **Admin Authorization:** Checked server-side against `public.admin_roles` (`user_id`, `role`, `revoked_at`) via `service_role` or `SECURITY DEFINER` helper `is_admin(auth.uid())`, never via user-editable `user_metadata`.

```mermaid
sequenceDiagram
    actor Guest as Visitor / Student
    participant Browser as Next.js Client
    participant API as Next.js Route Handler
    participant Auth as Supabase Auth
    participant DB as PostgreSQL (RLS)

    Guest->>Browser: Starts 1st Guest Listening/Reading Test
    Browser->>API: POST /api/guest/session
    API->>DB: Insert guest_sessions (signed HTTP-only cookie)
    API-->>Browser: 200 OK + Set-Cookie: ghostly_guest (HttpOnly, SameSite=Lax)

    Guest->>Browser: Submits Q1..Q39 answers
    Browser->>API: POST /api/practice/answer (with ghostly_guest cookie)
    API->>DB: Validate question, store guest_answer_receipt, compute correctness
    API-->>Browser: 200 OK (isCorrect + explanation + transcript)

    Note over Guest,Browser: Guest finishes session -> Gate Modal appears
    Guest->>Browser: Registers via Email/Password or Google OAuth
    Browser->>Auth: Sign Up / OAuth PKCE
    Auth-->>Browser: Authenticated Session Cookies
    Browser->>API: POST /api/guest/merge (uses ghostly_guest cookie)
    API->>DB: Verify cookie, check guest_progress_merges (idempotent), compute score server-side, insert test_attempts
    API-->>Browser: 200 OK (merged summary, clears ghostly_guest cookie)
```

---

## 3. Content Storage & Answer-Key Protection Architecture

- **Seed & Versioning Pipeline:** Authoritative TCF Canada content lives in `data/listening.json`, `data/reading.json`, `data/writing.json`, and `data/speaking.json` (excluded from `public/` and never imported in `"use client"` components).
- **Build/CLI Sync:** `scripts/import-content.ts` validates JSON files with Zod schemas, verifies `license_source` metadata, computes content hashes, and upserts into `content_versions`, `tests`, `questions`, `writing_prompts`, and `speaking_prompts`.
- **Database Protection:** `questions` (which holds `correct_option_id`, `transcript_fr`, `translation_en`, `key_sentence`, `explanation_en`, `distractor_explanations`, `vocabulary`) has **RLS enabled with NO public/authenticated `SELECT` policy**. Only server-side Route Handlers using `SUPABASE_SECRET_KEY` (service role) query it and project safe DTOs:
  - **Pre-submit DTO:** `{ id, prompt, audioUrl, passage, options: [{id, text}], cefrLevel, duplicateCount }`
  - **Post-submit Reveal DTO:** `{ isCorrect, correctOptionId, transcriptFr, translationEn, keySentence, explanationEn, distractorExplanations, vocabulary }`

---

## 4. Payment Architecture Overview

*(Detailed sequence, state machine, and reconciliation logic are documented in [payment-architecture.md](payment-architecture.md).)*

- **Server Catalogue:** `products` table holds authoritative `amount_minor` in `XAF` (`3000`, `1000`, `2500`).
- **Two Checkout Flows:**
  1. **Cameroon Mobile Money (`MTN` / `ORANGEMONEY`):** Server initiates Flutterwave Francophone Africa Mobile Money charge (`payment_options` / charge endpoint configured with `currency: 'XAF'`, `country: 'CM'`, `network`, `phone_number`, `tx_ref`), returning pending authorization instructions (USSD/OTP prompt on student's phone).
  2. **Visa / Mastercard:** Server creates Flutterwave Standard checkout link (`payment_options: 'card'`, `currency: 'XAF'`, `tx_ref`, `redirect_url`) and returns hosted checkout URL.
- **Trust Model:** Neither redirect query params nor raw webhook JSON grants entitlement. Fulfilment occurs **only** after:
  1. Webhook signature (`verif-hash` or `flutterwave-signature` HMAC) passes timing-safe check;
  2. Server calls Flutterwave Verify Transaction API (`GET /v3/transactions/{id}/verify`);
  3. Server matches `provider_tx_id`, `tx_ref`, `amount_minor`, `currency === 'XAF'`, `status === 'successful'`, and `customer.email`/`order.user_id`;
  4. Postgres RPC `fulfill_transaction_atomic(...)` acquires `FOR UPDATE` row lock on `transactions`, verifies `status = 'pending'`, transitions to `'successful'`, and writes to `entitlements` or `ai_credit_ledger` + `ai_credit_balances`.

---

## 5. AI Speaking Architecture

```mermaid
sequenceDiagram
    actor Student
    participant Browser as Speaking Simulator UI
    participant API as POST /api/speaking/evaluate
    participant DB as PostgreSQL (Atomic RPC)
    participant Gemini as Google Gemini (@google/genai)
    participant R2 as Cloudflare R2 (Optional Save)

    Student->>Browser: Selects Tâche 1/2/3 & clicks Record
    Browser->>Browser: MediaRecorder (detects audio/webm;codecs=opus or audio/mp4)
    Student->>Browser: Stops recording, reviews playback, clicks Submit (1 credit)
    Browser->>API: Multipart FormData (audio blob, promptId, tache, durationSec, saveAudio, idempotencyKey)

    API->>API: Verify Supabase user + MIME magic bytes + size <= 10MB + duration <= 300s
    API->>DB: RPC reserve_speaking_credit(user_id, prompt_id, tache, idempotency_key)
    alt Insufficient credits
        DB-->>API: ERR_INSUFFICIENT_CREDITS
        API-->>Browser: 402 Payment Required
    else Duplicate idempotency_key
        DB-->>API: Existing attempt status/result
        API-->>Browser: 200 OK (replay existing evaluation)
    else Credit reserved (balance - 1, attempt status='processing')
        DB-->>API: attempt_id, ledger_id
        API->>Gemini: models.generateContent(model=GEMINI_MODEL, audioBytes/File, rubricPrompt, responseSchema=SpeakingEvalZod)
        alt Gemini failure / timeout / invalid schema / empty audio
            API->>DB: RPC release_speaking_credit(attempt_id, reason)
            DB-->>API: Credit refunded (+1), status='failed'
            API-->>Browser: 422 / 502 Recoverable error (credit restored)
        else Valid structured JSON output
            opt saveAudio === true
                API->>R2: PutObject private/{user_id}/{attempt_id}.webm
            end
            API->>DB: RPC complete_speaking_evaluation(attempt_id, transcript, feedback_json, model_id, tokens_used, audio_path)
            DB-->>API: status='successful', credit consumed
            API-->>Browser: 200 OK (transcript + CEFR estimate + criteria feedback)
        end
    end
```

### Key AI Design Decisions
- **Model Configuration:** Read from `process.env.GEMINI_MODEL` (server-only). Tested against current December 2026 audio-capable models (e.g., `gemini-3.5-flash-lite` or `gemini-3.5-flash`) using `responseMimeType: "application/json"` + strict JSON/Zod `responseSchema`.
- **Audio Codec Negotiation:** Client probes `MediaRecorder.isTypeSupported` in priority order: `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4;codecs=mp4a.40.2` → `audio/mp4` → `audio/ogg;codecs=opus` (ensuring iOS Safari + Android Chrome compatibility).
- **Audio Upload Strategy:** For recordings ≤ 10 MB (typical 2–4.5 min Opus audio is 0.8–2.2 MB), pass inline base64 bytes (`inlineData`) directly to Gemini to avoid extra Gemini Files API cleanup latency, OR upload via Gemini Files API and `files.delete()` in `finally` if payload > 10 MB.
- **Privacy Default:** Raw audio stays in memory only during request execution and is **discarded immediately** after Gemini responds unless the user explicitly checks *"Save my audio recording (30-day retention)"*.

---

## 6. PWA Architecture

- **Manifest (`src/app/manifest.ts`):** `name: "GhostlyTCF"`, `short_name: "GhostlyTCF"`, `display: "standalone"`, `start_url: "/dashboard"`, `scope: "/"`, `theme_color: "#0b0f17"`, `background_color: "#0b0f17"`, icons (`192x192`, `512x512`, `maskable` 512x512) in `public/icons/`.
- **Service Worker (`public/sw.js`):** Handwritten lightweight SW (zero heavy Workbox runtime overhead) with explicit version constant `CACHE_VERSION = "ghostly-v1"`:
  - **Cache-First (with stale-while-revalidate):** Static assets (`/_next/static/*`, `/icons/*`, fonts, CSS).
  - **Network-First with Offline Fallback (`/offline`):** Public navigation shells (`/`, `/signin`).
  - **Strict `NetworkOnly` (NEVER Cached):** `/api/*`, `/auth/*`, `/dashboard/*` dynamic RSC requests (`RSC: 1` header), Supabase endpoints, Flutterwave endpoints.
  - **Activation Cleanup:** Deletes any cache keys !== `CACHE_VERSION`.
  - **Update Flow:** Client listens for `controllerchange` / `waiting` SW and shows a non-intrusive `"Update available — Refresh"` toast rather than silently mid-test reloading.
- **Install UX:**
  - **Android/Chromium:** Captures `beforeinstallprompt`, shows dismissible bottom banner after 1st completed engagement; persists dismissal in `localStorage` for 14 days; tracks `appinstalled` event before confirming install.
  - **iOS Safari:** Detects `iPad|iPhone|iPod` + `!window.navigator.standalone`, shows concise Share (`⎋`) → *"Add to Home Screen"* modal/banner.

---

## 7. Recommended Repository Folder Structure

```text
GhostlyTcf/
├── data/                         # Server-only TCF Canada JSON content (never imported in client code)
│   ├── listening.json
│   ├── reading.json
│   ├── writing.json
│   └── speaking.json
├── public/
│   ├── icons/                    # 192x192, 512x512, maskable PNGs, apple-touch-icon
│   ├── sw.js                     # Versioned Service Worker
│   └── robots.txt
├── scripts/
│   ├── import-content.ts         # Zod-validated JSON -> Supabase DB seeder
│   ├── verify-gemini-audio.ts    # Live audio smoke test for GEMINI_MODEL
│   └── reconcile-payments.ts     # Pending Flutterwave transaction sweep
├── supabase/
│   └── migrations/               # Sequential SQL migrations (tables, RLS, RPCs, indexes)
├── src/
│   ├── app/
│   │   ├── manifest.ts
│   │   ├── globals.css
│   │   ├── layout.tsx            # Dark-first ThemeProvider + SW registration + InstallBanner
│   │   ├── page.tsx              # Public Landing Page
│   │   ├── offline/page.tsx
│   │   ├── (auth)/signin/page.tsx
│   │   ├── (auth)/reset-password/page.tsx
│   │   ├── (app)/dashboard/      # Protected layout (Listening, Reading, Writing, Unique, Speaking, Account)
│   │   ├── (admin)/admin/        # Protected admin ops routes
│   │   └── api/                  # All server-authoritative Route Handlers
│   ├── components/
│   │   ├── ui/                   # Accessible primitives (Button, Modal, Tabs, AudioPlayer, ThemeToggle)
│   │   ├── practice/             # ListeningPlayer, ReadingSplitView, ExplanationDrawer, GuestGateModal
│   │   ├── writing/              # WritingLibrary, ModelAnswerCollapse
│   │   ├── speaking/             # SpeakingRecorder, TimerRing, FeedbackReport
│   │   └── payments/             # CheckoutModal, MoMoForm, PaymentStatusPoller
│   └── lib/
│       ├── supabase/             # browser.ts, server.ts, admin.ts (service_role)
│       ├── content/              # schemas.ts (Zod), loader.ts (server-only)
│       ├── payments/             # flutterwave.ts, pricing.ts, fulfillment.ts
│       ├── ai/                   # gemini.ts, speaking-schema.ts, prompts.ts
│       ├── security/             # rate-limit.ts, guest-cookie.ts, audio-validation.ts
│       └── pwa/                  # install-prompt.ts
└── tests/
    ├── unit/
    ├── integration/
    └── e2e/
```
