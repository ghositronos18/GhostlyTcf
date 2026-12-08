-- GhostlyTCF Initial Database Schema (Phase 1)
-- Aligns with reports/database-design.md and GhostlyTCF-PRD-reviewed.md v1.1

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enums
CREATE TYPE public.exam_module AS ENUM ('listening', 'reading');
CREATE TYPE public.cefr_level AS ENUM ('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
CREATE TYPE public.attempt_status AS ENUM ('in_progress', 'completed');
CREATE TYPE public.speaking_status AS ENUM ('processing', 'successful', 'failed');
CREATE TYPE public.order_status AS ENUM ('pending', 'paid', 'failed', 'cancelled', 'refunded');
CREATE TYPE public.transaction_status AS ENUM ('pending', 'successful', 'failed', 'cancelled', 'refunded');
CREATE TYPE public.credit_event_type AS ENUM ('purchase', 'reserve', 'consume', 'release', 'admin_adjustment');
CREATE TYPE public.content_status AS ENUM ('draft', 'published', 'archived');

-- 2. Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 3. User, Admin Role, and Credit Balance Tables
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

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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

CREATE TRIGGER trg_ai_credit_balances_updated_at
  BEFORE UPDATE ON public.ai_credit_balances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-provision profile + zero-credit balance when a new Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.ai_credit_balances (user_id, balance)
  VALUES (NEW.id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Content Catalogue Tables (Protected Server-Read Only)
CREATE TABLE public.content_versions (
  version TEXT PRIMARY KEY,
  exam_family TEXT NOT NULL DEFAULT 'tcf_canada',
  status public.content_status NOT NULL DEFAULT 'draft',
  source_license TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  published_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.tests (
  id TEXT PRIMARY KEY,
  content_version TEXT NOT NULL REFERENCES public.content_versions(version),
  exam_family TEXT NOT NULL DEFAULT 'tcf_canada',
  module public.exam_module NOT NULL,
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
  module public.exam_module NOT NULL,
  question_number INTEGER NOT NULL CHECK (question_number > 0),
  cefr_level public.cefr_level NOT NULL,
  is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  canonical_question_id TEXT NULL REFERENCES public.questions(id),
  duplicate_frequency INTEGER NOT NULL DEFAULT 1 CHECK (duplicate_frequency >= 1),
  preview_rank INTEGER NULL CHECK (preview_rank IS NULL OR preview_rank >= 1),
  audio_object_key TEXT NULL,
  passage_text TEXT NULL,
  prompt_text TEXT NOT NULL,
  options_json JSONB NOT NULL,
  correct_option_id TEXT NOT NULL,
  transcript_fr TEXT NULL,
  translation_en TEXT NULL,
  key_sentence TEXT NULL,
  explanation_en TEXT NOT NULL,
  distractor_explanations JSONB NULL,
  vocabulary_json JSONB NULL,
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

-- 5. Learning Progress, Bookmarks, Guest Merge, and Speaking Attempts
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
  module public.exam_module NOT NULL,
  test_id TEXT NOT NULL,
  content_version TEXT NOT NULL,
  status public.attempt_status NOT NULL DEFAULT 'completed',
  score INTEGER NOT NULL CHECK (score >= 0),
  total_questions INTEGER NOT NULL CHECK (total_questions > 0 AND score <= total_questions),
  cefr_estimate public.cefr_level NULL,
  answers JSONB NOT NULL DEFAULT '{}'::JSONB,
  guest_attempt_key TEXT NULL UNIQUE,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_test_attempts_updated_at
  BEFORE UPDATE ON public.test_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
  status public.speaking_status NOT NULL DEFAULT 'processing',
  failure_reason TEXT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE TRIGGER trg_speaking_attempts_updated_at
  BEFORE UPDATE ON public.speaking_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Monetisation, Entitlements, Credit Ledger & Audit Tables
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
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

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id),
  product_code TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XAF' CHECK (currency = 'XAF'),
  status public.order_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
  currency TEXT NOT NULL DEFAULT 'XAF' CHECK (currency = 'XAF'),
  status public.transaction_status NOT NULL DEFAULT 'pending',
  verified_at TIMESTAMPTZ NULL,
  provider_response JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  entitlement_code TEXT NOT NULL,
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
  event_type public.credit_event_type NOT NULL,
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

-- 7. Performance Indexes
CREATE INDEX idx_questions_unique_filter
  ON public.questions (module, cefr_level, is_duplicate);

CREATE INDEX idx_questions_preview_rank
  ON public.questions (module, cefr_level, preview_rank)
  WHERE preview_rank IS NOT NULL;

CREATE INDEX idx_test_attempts_user_recent
  ON public.test_attempts (user_id, module, created_at DESC);

CREATE INDEX idx_speaking_attempts_user_recent
  ON public.speaking_attempts (user_id, created_at DESC);

CREATE INDEX idx_transactions_pending_sweep
  ON public.transactions (status, created_at)
  WHERE status = 'pending';

CREATE INDEX idx_ai_credit_ledger_user_recent
  ON public.ai_credit_ledger (user_id, created_at DESC);

CREATE INDEX idx_bookmarks_user_type
  ON public.bookmarks (user_id, item_type);
