# GhostlyTCF — Database Design & ERD

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Engine:** Supabase PostgreSQL 15+ with Row Level Security (RLS) and `SECURITY DEFINER` Atomic RPCs

---

## 1. Design Improvements Over PRD Draft

To resolve the gaps and contradictions identified in `prd-analysis.md`:
1. **Promoted Required Tables:** `bookmarks`, `content_versions`, `tests`, `questions`, `writing_prompts`, `speaking_prompts`, `webhook_events`, `admin_roles`, and `audit_logs` are included as first-class MVP tables (not optional).
2. **Separated `ai_credit_balances` from `profiles`:** Prevents users from exploiting profile-update RLS policies to tamper with their own AI credit balance.
3. **Server-Side Answer-Key Isolation:** `questions` stores `correct_option_id`, `transcript_fr`, and `explanation_en` under strict RLS (`NO` public/authenticated `SELECT`), served exclusively through Next.js server handlers using `SUPABASE_SECRET_KEY`.
4. **Integer Minor-Unit Accounting:** All XAF amounts are stored as `integer` (`amount_minor`, where `1 XAF = 1` unit) with `CHECK (amount_minor > 0)`.

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1"
    AUTH_USERS ||--o| ADMIN_ROLES : "optional role"
    AUTH_USERS ||--|| AI_CREDIT_BALANCES : "1:1 balance"
    AUTH_USERS ||--o{ TEST_ATTEMPTS : "attempts"
    AUTH_USERS ||--o{ BOOKMARKS : "saves"
    AUTH_USERS ||--o{ SPEAKING_ATTEMPTS : "records"
    AUTH_USERS ||--o{ ORDERS : "places"
    AUTH_USERS ||--o{ TRANSACTIONS : "initiates"
    AUTH_USERS ||--o{ ENTITLEMENTS : "owns"
    AUTH_USERS ||--o{ AI_CREDIT_LEDGER : "ledger"
    AUTH_USERS ||--o{ GUEST_PROGRESS_MERGES : "merges"

    CONTENT_VERSIONS ||--o{ TESTS : "contains"
    CONTENT_VERSIONS ||--o{ WRITING_PROMPTS : "contains"
    CONTENT_VERSIONS ||--o{ SPEAKING_PROMPTS : "contains"
    TESTS ||--o{ QUESTIONS : "has"
    QUESTIONS ||--o| QUESTIONS : "canonical_question_id"

    PRODUCTS ||--o{ ORDERS : "ordered as"
    ORDERS ||--o{ TRANSACTIONS : "paid via"
    TRANSACTIONS ||--o{ ENTITLEMENTS : "grants"
    TRANSACTIONS ||--o{ AI_CREDIT_LEDGER : "credits"
    SPEAKING_ATTEMPTS ||--o{ AI_CREDIT_LEDGER : "reserves/consumes"

    PROFILES {
        uuid id PK
        text email
        text phone_number
        text preferred_language
        text prep_goal
        timestamptz deleted_at
    }
    AI_CREDIT_BALANCES {
        uuid user_id PK
        integer balance
        timestamptz updated_at
    }
    CONTENT_VERSIONS {
        text version PK
        text status
        text source_license
        timestamptz published_at
    }
    TESTS {
        text id PK
        text content_version FK
        text module
        text title
        integer question_count
        text audio_base_path
    }
    QUESTIONS {
        text id PK
        text test_id FK
        text module
        text cefr_level
        boolean is_duplicate
        text canonical_question_id FK
        integer preview_rank
        jsonb options_json
        text correct_option_id
    }
    TEST_ATTEMPTS {
        uuid id PK
        uuid user_id FK
        text module
        text test_id
        text content_version
        text status
        integer score
        integer total_questions
        text cefr_estimate
        jsonb answers
        text guest_attempt_key UK
    }
    BOOKMARKS {
        uuid id PK
        uuid user_id FK
        text item_type
        text item_id
    }
    SPEAKING_ATTEMPTS {
        uuid id PK
        uuid user_id FK
        smallint tache
        text prompt_id
        text status
        text idempotency_key
        text model_id
        integer tokens_used
        text audio_storage_path
        jsonb feedback_json
    }
    PRODUCTS {
        uuid id PK
        text code UK
        integer amount_minor
        text currency
        text product_type
        integer quantity
        boolean is_active
    }
    ORDERS {
        uuid id PK
        uuid user_id FK
        uuid product_id FK
        integer amount_minor
        text currency
        text status
    }
    TRANSACTIONS {
        uuid id PK
        uuid order_id FK
        uuid user_id FK
        text tx_ref UK
        text provider_transaction_id UK
        text payment_method
        text network
        integer amount_minor
        text status
    }
    ENTITLEMENTS {
        uuid id PK
        uuid user_id FK
        text entitlement_code
        uuid source_transaction_id FK
        timestamptz revoked_at
    }
    AI_CREDIT_LEDGER {
        uuid id PK
        uuid user_id FK
        text event_type
        integer delta
        uuid speaking_attempt_id FK
        uuid transaction_id FK
        text idempotency_key UK
    }
```

---

## 3. PostgreSQL Schema Specification

### 3.1 Core Enums
```sql
CREATE TYPE exam_module AS ENUM ('listening', 'reading');
CREATE TYPE cefr_level AS ENUM ('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
CREATE TYPE attempt_status AS ENUM ('in_progress', 'completed');
CREATE TYPE speaking_status AS ENUM ('processing', 'successful', 'failed');
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'failed', 'cancelled', 'refunded');
CREATE TYPE transaction_status AS ENUM ('pending', 'successful', 'failed', 'cancelled', 'refunded');
CREATE TYPE credit_event_type AS ENUM ('purchase', 'reserve', 'consume', 'release', 'admin_adjustment');
CREATE TYPE content_status AS ENUM ('draft', 'published', 'archived');
```

### 3.2 User, Role & Credit Balance Tables
```sql
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  phone_number TEXT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'fr')),
  prep_goal TEXT NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.admin_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'content_editor', 'finance_viewer')),
  granted_by UUID NULL REFERENCES auth.users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ NULL
);

CREATE TABLE public.ai_credit_balances (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3.3 Content Catalogue Tables (Protected Server-Read Only)
```sql
CREATE TABLE public.content_versions (
  version TEXT PRIMARY KEY,
  exam_family TEXT NOT NULL DEFAULT 'tcf_canada',
  status content_status NOT NULL DEFAULT 'draft',
  source_license TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  published_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.tests (
  id TEXT PRIMARY KEY,
  content_version TEXT NOT NULL REFERENCES public.content_versions(version),
  exam_family TEXT NOT NULL DEFAULT 'tcf_canada',
  module exam_module NOT NULL,
  title TEXT NOT NULL,
  test_number INTEGER NOT NULL CHECK (test_number > 0),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  is_guest_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.questions (
  id TEXT PRIMARY KEY,
  test_id TEXT NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  content_version TEXT NOT NULL REFERENCES public.content_versions(version),
  module exam_module NOT NULL,
  question_number INTEGER NOT NULL CHECK (question_number > 0),
  cefr_level cefr_level NOT NULL,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  canonical_question_id TEXT NULL REFERENCES public.questions(id),
  duplicate_frequency INTEGER NOT NULL DEFAULT 1 CHECK (duplicate_frequency >= 1),
  preview_rank INTEGER NULL, -- 1..3 for deterministic free Unique Questions preview per module+level
  audio_object_key TEXT NULL,
  passage_text TEXT NULL,
  prompt_text TEXT NOT NULL,
  options_json JSONB NOT NULL,          -- [{ "id": "A", "text": "..." }, ...]
  correct_option_id TEXT NOT NULL,      -- NEVER sent to client pre-submit
  transcript_fr TEXT NULL,              -- NEVER sent to client pre-submit
  translation_en TEXT NULL,             -- NEVER sent to client pre-submit
  key_sentence TEXT NULL,               -- NEVER sent to client pre-submit
  explanation_en TEXT NOT NULL,         -- NEVER sent to client pre-submit
  distractor_explanations JSONB NULL,   -- NEVER sent to client pre-submit
  vocabulary_json JSONB NULL,           -- NEVER sent to client pre-submit
  source_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, question_number)
);

CREATE TABLE public.writing_prompts (
  id TEXT PRIMARY KEY,
  content_version TEXT NOT NULL REFERENCES public.content_versions(version),
  tache SMALLINT NOT NULL CHECK (tache IN (1, 2, 3)),
  category TEXT NOT NULL,
  title_fr TEXT NOT NULL,
  instructions_fr TEXT NOT NULL,
  instructions_en TEXT NULL,
  min_words INTEGER NOT NULL CHECK (min_words > 0),
  max_words INTEGER NOT NULL CHECK (max_words >= min_words),
  guidance_en TEXT NOT NULL,
  useful_phrases_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  vocabulary_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  model_answer_fr TEXT NOT NULL,
  is_guest_preview BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.speaking_prompts (
  id TEXT PRIMARY KEY,
  content_version TEXT NOT NULL REFERENCES public.content_versions(version),
  tache SMALLINT NOT NULL CHECK (tache IN (1, 2, 3)),
  category TEXT NOT NULL,
  title_fr TEXT NOT NULL,
  instructions_fr TEXT NOT NULL,
  instructions_en TEXT NULL,
  prep_seconds INTEGER NOT NULL CHECK (prep_seconds >= 0),
  speak_seconds INTEGER NOT NULL CHECK (speak_seconds > 0),
  rubric_notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3.4 Learning Progress, Bookmarks & Guest Merge Tables
```sql
CREATE TABLE public.guest_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  consumed_module TEXT NULL CHECK (consumed_module IN ('listening', 'reading', 'writing')),
  consumed_test_id TEXT NULL,
  writing_viewed_ids TEXT[] NOT NULL DEFAULT '{}',
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module exam_module NOT NULL,
  test_id TEXT NOT NULL,
  content_version TEXT NOT NULL,
  status attempt_status NOT NULL DEFAULT 'completed',
  score INTEGER NOT NULL CHECK (score >= 0),
  total_questions INTEGER NOT NULL CHECK (total_questions > 0 AND score <= total_questions),
  cefr_estimate cefr_level NULL,
  answers JSONB NOT NULL DEFAULT '{}'::JSONB, -- { "q_id": { "selected": "B", "isCorrect": true } }
  guest_attempt_key TEXT NULL UNIQUE,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.guest_progress_merges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_session_id UUID NOT NULL UNIQUE REFERENCES public.guest_sessions(id),
  merge_status TEXT NOT NULL CHECK (merge_status IN ('completed', 'skipped', 'rejected')),
  merged_attempt_id UUID NULL REFERENCES public.test_attempts(id),
  merged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('writing_prompt', 'question')),
  item_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, item_type, item_id)
);

CREATE TABLE public.speaking_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tache SMALLINT NOT NULL CHECK (tache IN (1, 2, 3)),
  prompt_id TEXT NOT NULL REFERENCES public.speaking_prompts(id),
  transcript TEXT NULL,
  feedback_json JSONB NULL,
  model_id TEXT NULL,
  tokens_used INTEGER NULL CHECK (tokens_used >= 0),
  audio_storage_path TEXT NULL,
  audio_expires_at TIMESTAMPTZ NULL,
  status speaking_status NOT NULL DEFAULT 'processing',
  failure_reason TEXT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);
```

### 3.5 Monetisation, Entitlements, Ledger & Audit Tables
```sql
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE, -- 'unique_bank_unlock', 'ai_token_pack_5', 'ai_token_pack_15'
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XAF' CHECK (currency = 'XAF'),
  product_type TEXT NOT NULL CHECK (product_type IN ('entitlement', 'ai_credits')),
  quantity INTEGER NULL CHECK (quantity IS NULL OR quantity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id),
  product_code TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XAF',
  status order_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  tx_ref TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'flutterwave',
  provider_transaction_id TEXT NULL UNIQUE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('mobilemoneyxaf', 'card')),
  network TEXT NULL CHECK (network IS NULL OR network IN ('MTN', 'ORANGEMONEY', 'VISA', 'MASTERCARD')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XAF',
  status transaction_status NOT NULL DEFAULT 'pending',
  verified_at TIMESTAMPTZ NULL,
  provider_response JSONB NULL, -- sanitized subset only
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  entitlement_code TEXT NOT NULL, -- 'unique_bank_unlock'
  source_transaction_id UUID NOT NULL UNIQUE REFERENCES public.transactions(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX uq_active_user_entitlement
  ON public.entitlements (user_id, entitlement_code)
  WHERE revoked_at IS NULL;

CREATE TABLE public.ai_credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_type credit_event_type NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  speaking_attempt_id UUID NULL REFERENCES public.speaking_attempts(id),
  transaction_id UUID NULL REFERENCES public.transactions(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'flutterwave',
  event_type TEXT NOT NULL,
  provider_event_id TEXT NULL,
  tx_ref TEXT NULL,
  signature_valid BOOLEAN NOT NULL,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  payload_sanitized JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ NULL
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NULL REFERENCES auth.users(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 4. Critical Indexes & Performance Considerations

| Table | Index | Purpose |
|---|---|---|
| `questions` | `(module, cefr_level, is_duplicate)` | Fast Unique Questions filtering & counts |
| `questions` | `(module, cefr_level, preview_rank) WHERE preview_rank IS NOT NULL` | Instant deterministic preview lookup |
| `test_attempts` | `(user_id, module, created_at DESC)` | Dashboard progress & accuracy queries |
| `speaking_attempts` | `(user_id, created_at DESC)` | Speaking attempt history |
| `transactions` | `(status, created_at) WHERE status = 'pending'` | Reconciliation sweep for delayed/missed webhooks |
| `ai_credit_ledger` | `(user_id, created_at DESC)` | User billing/credit audit view |
| `bookmarks` | `(user_id, item_type)` | Writing bookmarks lookup |

---

## 5. Atomic Postgres RPCs (`SECURITY DEFINER`)

All state transitions involving credits or payment fulfilment MUST run inside Postgres transactions with `SET search_path = public, pg_temp` and `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`:

1. `reserve_speaking_credit(p_user_id, p_prompt_id, p_tache, p_idempotency_key)`:
   - Checks `speaking_attempts` for `(p_user_id, p_idempotency_key)`. If present, returns existing row (idempotent).
   - Locks `ai_credit_balances` (`SELECT balance FROM ai_credit_balances WHERE user_id = p_user_id FOR UPDATE`).
   - Rejects if `balance < 1`.
   - Decrements `balance = balance - 1`, inserts `speaking_attempts` (`status = 'processing'`), inserts `ai_credit_ledger` (`event_type = 'reserve'`, `delta = -1`, `idempotency_key = 'reserve:' || p_user_id || ':' || p_idempotency_key`).
2. `complete_speaking_evaluation(p_attempt_id, p_transcript, p_feedback_json, p_model_id, p_tokens_used, p_audio_path, p_audio_expires_at)`:
   - Locks `speaking_attempts` where `status = 'processing'`.
   - Marks `status = 'successful'` and inserts `ai_credit_ledger` audit marker (or marks reservation finalized). Note: since `reserve` already decremented `balance` by `-1`, `consume` logs the finalization without double-subtracting (or `reserve` holds via separate `reserved_balance` column and `consume` moves `reserved -> consumed`). **Recommended clean ledger math:** Keep `balance` decremented on `reserve` (`delta = -1`), log `consume` (`delta = 0` or use `available_balance` + `reserved_balance` two-column model so `SUM(delta)` in ledger always equals `available + reserved`!). Let's use **two-column model (`available_credits`, `reserved_credits`)** or track `reserve (-1)` and `release (+1)` — actually:
     - `purchase`: `delta = +5` (`available += 5`)
     - `reserve`: `delta = -1` (`available -= 1`, `reserved += 1`)
     - `consume`: `delta = 0` (`reserved -= 1`, sets `speaking_attempt_id`, records finalized usage) — OR keep ledger strictly `available` deltas (`purchase +5`, `reserve -1`, `release +1`) and track `consume` state on `speaking_attempts.status = 'successful'`! Keeping `ai_credit_ledger.delta` strictly reflecting `available_credits` changes (`purchase +N`, `reserve -1`, `release +1`, `admin_adjustment ±N`) guarantees `SUM(delta) == ai_credit_balances.balance` at all times, making accounting audits 100% invariant!
3. `release_speaking_credit(p_attempt_id, p_reason)`:
   - Locks `speaking_attempts` where `status = 'processing'`.
   - Sets `status = 'failed'`, `failure_reason = p_reason`.
   - Increments `ai_credit_balances.balance + 1` and inserts `ai_credit_ledger` (`event_type = 'release'`, `delta = +1`, `idempotency_key = 'release:' || p_attempt_id`).
4. `fulfill_transaction_atomic(p_tx_ref, p_provider_tx_id, p_amount_minor, p_currency, p_provider_response)`:
   - Locks `transactions` (`WHERE tx_ref = p_tx_ref FOR UPDATE`).
   - If `status = 'successful'`, returns `already_fulfilled = true` (idempotent no-op).
   - Verifies `status = 'pending'`, `amount_minor = p_amount_minor`, `currency = p_currency`.
   - Updates `transactions.status = 'successful'`, `orders.status = 'paid'`.
   - Depending on `products.product_type`:
     - `'entitlement'`: inserts into `entitlements` (`ON CONFLICT DO NOTHING`).
     - `'ai_credits'`: increments `ai_credit_balances.balance + quantity` (upsert) and inserts `ai_credit_ledger` (`event_type = 'purchase'`, `delta = +quantity`, `idempotency_key = 'tx:' || transaction_id`).

---

## 6. Row Level Security (RLS) Policy Matrix

| Table | `anon` | `authenticated` (`auth.uid()`) | `service_role` |
|---|---|---|---|
| `profiles` | None | `SELECT` own row; `UPDATE` own `phone_number`, `preferred_language`, `prep_goal` only | Full |
| `admin_roles` | None | `SELECT` own row only | Full |
| `ai_credit_balances` | None | `SELECT` own row only | Full |
| `content_versions`, `tests`, `questions`, `writing_prompts`, `speaking_prompts` | **None** (served via server DTOs!) | **None** (prevents answer-key & model-answer scraping via Supabase REST!) | Full |
| `guest_sessions`, `guest_progress_merges` | None | `SELECT` own `guest_progress_merges` | Full |
| `test_attempts` | None | `SELECT`, `INSERT` own rows (only via validated server route preferred; `INSERT` blocked if enforcing server-scored attempts!) | Full |
| `bookmarks` | None | `SELECT`, `INSERT`, `DELETE` own rows (`auth.uid() = user_id`) | Full |
| `speaking_attempts` | None | `SELECT` own rows; `DELETE` own rows (metadata/audio cleanup) | Full |
| `products` | `SELECT` where `is_active = true` | `SELECT` where `is_active = true` | Full |
| `orders`, `transactions`, `entitlements`, `ai_credit_ledger` | None | `SELECT` own rows (`auth.uid() = user_id`) | Full |
| `webhook_events`, `audit_logs` | None | None (admin route uses `service_role`) | Full |

> [!IMPORTANT]
> Blocking direct `anon` and `authenticated` reads on `questions`, `writing_prompts`, and `test_attempts` writes guarantees students cannot query `https://<project>.supabase.co/rest/v1/questions?select=*` using the public publishable key (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) to dump answer keys or fake scores! All content delivery and attempt scoring runs through Next.js API routes.
