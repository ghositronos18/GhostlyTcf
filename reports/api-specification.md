# GhostlyTCF — API Endpoint Specification

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Framework:** Next.js App Router Route Handlers (`src/app/api/**`)  
**Validation:** Strict Zod input/output schemas; server-derived `user_id` via `supabase.auth.getUser()`.

---

## 1. API Design & Security Conventions

- **Authentication:** Protected endpoints verify Supabase session cookies via `@supabase/ssr` `getUser()`. Unauthenticated calls return `401 Unauthorized`.
- **Error Envelope:** Uniform safe JSON shape `{ error: { code: string, message: string, details?: unknown } }` — never leaks stack traces, SQL errors, or secrets.
- **Rate Limiting:** Applied per IP (guest/auth endpoints) and per `user_id` (payment/AI endpoints) returning `429 Too Many Requests` with `Retry-After` header.
- **CSRF / Origin Check:** Mutating routes (`POST`, `PATCH`, `DELETE`) verify `Origin` / `Host` matches `APP_URL` (excluding external webhooks like `/api/webhooks/flutterwave`).

---

## 2. Endpoint Inventory

### 2.1 Health & Authentication
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Liveness check + Supabase connectivity check (no secrets returned). |
| `GET` | `/api/auth/callback` | Public | Exchanges Supabase OAuth / email verification / reset `code` for session cookies. |

### 2.2 Guest Trial & Merge
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/guest/session` | Public (IP rate-limited) | Issues signed HTTP-only `ghostly_guest` cookie + DB `guest_sessions` row if not already present. |
| `GET` | `/api/guest/status` | Guest cookie | Returns guest trial eligibility (`consumedModule`, `isCompleted`, `writingViewedCount`). |
| `POST` | `/api/guest/merge` | Authenticated + Guest cookie | Idempotently validates guest answers against server keys, computes score, inserts `test_attempts` + `guest_progress_merges`, clears guest cookie. |

**`POST /api/guest/merge` Contract:**
- Request: `{ clientAttempt?: { module: "listening"|"reading", testId: string, answers: Record<string, string> } }` (Server cross-checks against `guest_sessions` receipts; never accepts client score!)
- Response `200`: `{ merged: true, alreadyMerged: boolean, attemptId: string, score: number, totalQuestions: number }`

### 2.3 Core Practice (Listening & Reading)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/tests` | Public / Auth | Lists published TCF Canada tests (`id`, `module`, `title`, `testNumber`, `questionCount`, `isGuestEligible`) + user's latest attempt summary if logged in. |
| `GET` | `/api/tests/[testId]` | Auth OR valid Guest trial | Returns test questions **stripped of** `correct_option_id`, `transcript_fr`, `translation_en`, `key_sentence`, `explanation_en`, `distractor_explanations`, and `vocabulary_json`. |
| `POST` | `/api/practice/answer` | Auth OR valid Guest trial | Validates single question submission, checks quota for guests, persists answer/receipt, and returns reveal payload for **that question only**. |
| `POST` | `/api/practice/complete` | Auth OR valid Guest trial | Finalizes test attempt (`status = 'completed'`), computes authoritative `score` & `cefr_estimate`, marks guest session completed if guest. |
| `GET` | `/api/attempts` | Authenticated | Lists user's completed Listening/Reading attempts with scores and timestamps. |
| `GET` | `/api/attempts/[attemptId]` | Authenticated (owner) | Returns full review of a completed attempt including explanations for previously answered questions. |

**`POST /api/practice/answer` Contract:**
- Request: `{ testId: string, questionId: string, selectedOptionId: string, attemptId?: string }`
- Response `200`:
  ```json
  {
    "questionId": "q_list_01_09",
    "selectedOptionId": "B",
    "isCorrect": true,
    "correctOptionId": "B",
    "reveal": {
      "transcriptFr": "...",
      "translationEn": "...",
      "keySentence": "...",
      "explanationEn": "...",
      "distractorExplanations": { "A": "...", "C": "...", "D": "..." },
      "vocabulary": [{ "term": "...", "meaning": "..." }]
    }
  }
  ```
- Error `403 GUEST_GATE_REQUIRED`: Returned when guest has already completed their 1 permitted session or attempts a different test.

### 2.4 Writing Library & Bookmarks
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/writing/prompts` | Public / Auth | Filters by `tache` (`1|2|3`), `category`, `q` (search). Guests receive max **3** preview prompts (`is_guest_preview = true`) + `gated: true` metadata; authenticated users receive full paginated list. |
| `GET` | `/api/writing/prompts/[promptId]` | Auth OR Guest (within 3-prompt limit) | Returns full prompt guidance, phrases, and collapsible model answer (tagged `isExampleOnly: true`). |
| `GET` | `/api/bookmarks` | Authenticated | Lists user's bookmarked Writing prompts / questions. |
| `POST` | `/api/bookmarks` | Authenticated | Toggles or adds bookmark `{ itemType: "writing_prompt", itemId }`. |
| `DELETE` | `/api/bookmarks/[itemId]` | Authenticated | Removes bookmark. |

### 2.5 Unique Questions Drill Mode
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/unique-questions` | Authenticated | Query params: `module` (`listening|reading`), `level` (`A1..C2`), `search`, `page`, `limit`. Checks `entitlements` for `unique_bank_unlock`. Without entitlement, returns **only the 3 deterministic preview questions** (`preview_rank <= 3`) per level/module + `hasEntitlement: false, totalAvailable: N`. |
| `POST` | `/api/unique-questions/answer` | Authenticated | Validates access (entitled OR `preview_rank <= 3`), records practice answer, and returns reveal payload. Returns `403 ENTITLEMENT_REQUIRED` if user tries to submit a non-preview question without purchase. |

### 2.6 AI Speaking Simulator
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/speaking/prompts` | Authenticated | Lists Tâche 1/2/3 prompts with `prepSeconds` and `speakSeconds`. |
| `POST` | `/api/speaking/evaluate` | Authenticated | `multipart/form-data`: `audio` (File), `promptId`, `tache` (`1|2|3`), `durationSeconds`, `saveAudio` (`boolean`), `idempotencyKey` (`UUID`). Atomically reserves 1 credit, calls Gemini, saves result, or releases credit on failure. |
| `GET` | `/api/speaking/attempts` | Authenticated | Paginated history of user's speaking evaluations (`status`, `tache`, `cefrEstimate`, `createdAt`). |
| `GET` | `/api/speaking/attempts/[attemptId]` | Authenticated (owner) | Full transcript, criteria feedback, and short-lived signed R2 audio URL (if `saveAudio` was enabled and not expired). |
| `DELETE` | `/api/speaking/attempts/[attemptId]` | Authenticated (owner) | Deletes attempt record and any stored audio object in R2. |

**`POST /api/speaking/evaluate` Response (`200 OK`):**
```json
{
  "attemptId": "uuid",
  "status": "successful",
  "disclaimer": "Educational AI estimate only — not an official TCF Canada score.",
  "remainingCredits": 4,
  "evaluation": {
    "transcript": "...",
    "cefrEstimate": "B2",
    "scores": {
      "fluencyCoherence": 4,
      "lexicalRange": 4,
      "grammaticalAccuracy": 3,
      "taskRelevance": 5,
      "pronunciation": 4
    },
    "strengths": ["..."],
    "improvements": ["..."],
    "correctedPhrasing": [{ "original": "...", "corrected": "...", "note": "..." }],
    "suggestedPractice": ["..."]
  }
}
```

### 2.7 Payments & Webhooks
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/products` | Public | Lists active products from `products` table (`code`, `name`, `amountMinor`, `currency`, `productType`, `quantity`). |
| `POST` | `/api/payments/initiate` | Authenticated | Creates pending `orders` + `transactions`, initiates Flutterwave charge/checkout, returns next action (`checkoutUrl` for card, or `status: "pending_authorization"` + USSD instructions for MoMo). |
| `GET` | `/api/payments/status` | Authenticated | Query `?tx_ref=...` — checks DB status; if still `pending` and >10s old, performs server-side Flutterwave transaction verification fallback (`reconcileIfVerified`). Never trusts query params from return URL! |
| `GET` | `/api/payments/history` | Authenticated | Lists user's orders, transactions, entitlements, and AI credit ledger entries. |
| `POST` | `/api/webhooks/flutterwave` | Flutterwave signature | Verifies `verif-hash` / `flutterwave-signature`, logs `webhook_events`, verifies transaction via Flutterwave API, atomically fulfills pending transaction, returns `200 OK`. |

### 2.8 Account & Profile
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/account` | Authenticated | Returns profile, `ai_credit_balances.balance`, active `entitlements`, and progress stats. |
| `PATCH` | `/api/account` | Authenticated | Updates permitted profile fields only (`phone_number`, `preferred_language`, `prep_goal`). |
| `DELETE` | `/api/account` | Authenticated | Scrubs PII, deletes learning history/saved audio, revokes sessions, preserves anonymized financial ledger references if required. |

### 2.9 Admin Operations (`/api/admin/*`)
All routes require authenticated user present in `public.admin_roles` with `revoked_at IS NULL`:
- `POST /api/admin/content/import` — Validates & imports content JSON into a new `content_versions` draft.
- `PATCH /api/admin/content/[version]/publish` — Publishes/unpublishes a content version.
- `PATCH /api/admin/questions/[id]` — Updates `is_duplicate`, `canonical_question_id`, `cefr_level`, `preview_rank` + writes `audit_logs`.
- `PATCH /api/admin/products/[code]` — Updates XAF `amount_minor` or `is_active` + writes `audit_logs`.
- `GET /api/admin/payments/reconcile` — Lists stuck `pending` transactions; `POST /api/admin/payments/reconcile` triggers server-side Flutterwave verification sweep.
- `POST /api/admin/credits/adjust` — Grants/deducts AI credits with mandatory `reason` string + `audit_logs` + `ai_credit_ledger` (`admin_adjustment`).
