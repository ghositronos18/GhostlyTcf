-- Task D v1.5.5 + v1.5.6 — Complete Postgres Migration
-- Run in Supabase SQL Editor only. Additive only. No secrets in this file.
-- Env required in app (never paste here): FLW_SECRET_KEY, FLW_WEBHOOK_HASH, GEMINI_API_KEY, APP_ORIGIN
-- Status: APPROVED v1.5.6 + APPROVED PRICES on 2026-12-15

-- ============ EXTENSIONS ============
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============ TABLES ============

-- profiles: cache only for speaking_credits_cached. Source of truth = credit_batches.
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  has_unique_bank BOOLEAN NOT NULL DEFAULT FALSE,
  speaking_credits_cached INT NOT NULL DEFAULT 0 CHECK (speaking_credits_cached >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Fix: profiles may already exist from auth work without the Task D columns.
-- CREATE TABLE IF NOT EXISTS skips in that case, so add the columns explicitly.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS has_unique_bank BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS speaking_credits_cached INT NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- payment_intents: pending-first source of truth
CREATE TABLE IF NOT EXISTS public.payment_intents (
  tx_ref TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL CHECK (product_id IN ('unique_bank_unlock','ai_token_pack_5','ai_token_pack_15')),
  expected_amount NUMERIC(12,2) NOT NULL CHECK (expected_amount > 0),
  expected_currency TEXT NOT NULL CHECK (expected_currency IN ('XAF','USD','EUR','CAD')),
  credits_to_add INT NOT NULL CHECK (credits_to_add >= 0),
  unlocks_unique_bank BOOLEAN NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','completed','failed','fraud_flagged','expired','refunded','refund_pending','refund_failed','late_payment')),
  flw_transaction_id TEXT NULL,
  flw_ref TEXT NULL,
  flw_payment_method TEXT NULL CHECK (flw_payment_method IN ('hosted','mobile_money_franco') OR flw_payment_method IS NULL),
  flw_phone TEXT NULL,
  flw_network TEXT NULL CHECK (flw_network IN ('MTN','Orange') OR flw_network IS NULL),
  paid_amount NUMERIC(12,2) NULL,
  paid_currency TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '60 minutes'),
  CONSTRAINT chk_product_consistency CHECK (
    (product_id = 'unique_bank_unlock' AND credits_to_add = 0 AND unlocks_unique_bank = TRUE)
    OR (product_id IN ('ai_token_pack_5','ai_token_pack_15') AND credits_to_add IN (5,15) AND unlocks_unique_bank = FALSE)
  )
);

-- credit_batches: one row per AI-pack purchase. Per-batch expiry.
CREATE TABLE IF NOT EXISTS public.credit_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payment_tx_ref TEXT NOT NULL UNIQUE REFERENCES public.payment_intents(tx_ref) ON DELETE RESTRICT,
  product_id TEXT NOT NULL CHECK (product_id IN ('ai_token_pack_5','ai_token_pack_15')),
  credits_total INT NOT NULL CHECK (credits_total > 0),
  credits_remaining INT NOT NULL CHECK (credits_remaining >= 0 AND credits_remaining <= credits_total),
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','refunded'))
);

-- credit_ledger: audit only. UNIQUE (user_id, reference_id, reason) = idempotency key.
CREATE TABLE IF NOT EXISTS public.credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id UUID NULL REFERENCES public.credit_batches(id) ON DELETE SET NULL,
  payment_tx_ref TEXT NULL REFERENCES public.payment_intents(tx_ref) ON DELETE SET NULL,
  delta INT NOT NULL CHECK (delta <> 0 OR reason = 'refund_failed_expired'),
  reason TEXT NOT NULL CHECK (reason IN ('purchase','evaluation','evaluation_restore','refund','refund_failed_expired','expiry','manual_adjust')),
  balance_after INT NOT NULL,
  reference_id TEXT NOT NULL,
  admin_user_id UUID NULL,
  reason_text TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ledger_idempotency UNIQUE (user_id, reference_id, reason)
);

-- speaking_attempts: client-generated attempt_id is PK. Inserted BEFORE Gemini.
CREATE TABLE IF NOT EXISTS public.speaking_attempts (
  attempt_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id UUID NULL REFERENCES public.credit_batches(id) ON DELETE SET NULL,
  task_type TEXT NOT NULL CHECK (task_type IN ('Tâche 1','Tâche 2','Tâche 3')),
  prompt_text TEXT NOT NULL CHECK (char_length(prompt_text) <= 2000),
  audio_size INT NOT NULL CHECK (audio_size > 0 AND audio_size <= 8388608),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','failed')),
  processing_started_at TIMESTAMPTZ NULL,
  estimated_cefr TEXT NULL CHECK (estimated_cefr IN ('A1','A2','B1','B2','C1','C2') OR estimated_cefr IS NULL),
  fluency_score INT NULL CHECK (fluency_score BETWEEN 0 AND 20 OR fluency_score IS NULL),
  grammar_feedback TEXT NULL CHECK (grammar_feedback IS NULL OR char_length(grammar_feedback) <= 2000),
  vocabulary_feedback TEXT NULL CHECK (vocabulary_feedback IS NULL OR char_length(vocabulary_feedback) <= 2000),
  task_relevance TEXT NULL CHECK (task_relevance IS NULL OR char_length(task_relevance) <= 2000),
  key_improvements TEXT NULL CHECK (key_improvements IS NULL OR char_length(key_improvements) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL
);

-- flutterwave_webhook_events: claim + timeout + retry
CREATE TABLE IF NOT EXISTS public.flutterwave_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flutterwave_transaction_id TEXT NOT NULL,
  event TEXT NOT NULL,
  tx_ref TEXT NULL,
  payload JSONB NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (processing_status IN ('pending','claimed','processed','rejected','failed')),
  claimed_at TIMESTAMPTZ NULL,
  claimed_by TEXT NULL,
  retry_count INT NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  rejection_reason TEXT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_webhook_event UNIQUE (flutterwave_transaction_id, event)
);

-- refund_requests: provider-first lifecycle
CREATE TABLE IF NOT EXISTS public.refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_tx_ref TEXT NOT NULL REFERENCES public.payment_intents(tx_ref) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  refund_type TEXT NOT NULL CHECK (refund_type IN ('ai_pack','unique_bank')),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','provider_refund_initiated','provider_refund_succeeded','provider_refund_failed','db_refunded','blocked_consumed','blocked_used','failed')),
  flw_refund_id TEXT NULL,
  failure_reason TEXT NULL,
  admin_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- profile_creation_failures: trigger never aborts auth insert
CREATE TABLE IF NOT EXISTS public.profile_creation_failures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL,
  error_text TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- test_attempts: minimum for Task D Unique refund eligibility (v1.5.6 Fix 2)
CREATE TABLE IF NOT EXISTS public.test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_unique BOOLEAN NOT NULL DEFAULT FALSE,
  test_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Fix: test_attempts already exists from Attempts work without is_unique.
-- CREATE TABLE IF NOT EXISTS skips in that case, so add the column explicitly.
ALTER TABLE public.test_attempts ADD COLUMN IF NOT EXISTS is_unique BOOLEAN NOT NULL DEFAULT FALSE;
-- ============ INDEXES ============
CREATE UNIQUE INDEX IF NOT EXISTS ux_pending_intent ON public.payment_intents (user_id, product_id) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS ux_flw_transaction_id ON public.payment_intents (flw_transaction_id) WHERE flw_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_batches_user_expiry ON public.credit_batches (user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_batches_user_status ON public.credit_batches (user_id, status);
CREATE INDEX IF NOT EXISTS idx_ledger_user_created ON public.credit_ledger (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_batch ON public.credit_ledger (batch_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user_created ON public.speaking_attempts (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_test_attempts_user_unique ON public.test_attempts (user_id, is_unique);
CREATE INDEX IF NOT EXISTS idx_webhook_status_claimed ON public.flutterwave_webhook_events (processing_status, claimed_at);

-- ============ RLS ============
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speaking_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flutterwave_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_creation_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_attempts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='profiles_select_own') THEN
    CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT USING (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='speaking_attempts' AND policyname='attempts_select_own') THEN
    CREATE POLICY "attempts_select_own" ON public.speaking_attempts FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='credit_batches' AND policyname='batches_select_own') THEN
    CREATE POLICY "batches_select_own" ON public.credit_batches FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='credit_ledger' AND policyname='ledger_select_own') THEN
    CREATE POLICY "ledger_select_own" ON public.credit_ledger FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='test_attempts' AND policyname='test_attempts_select_own') THEN
    CREATE POLICY "test_attempts_select_own" ON public.test_attempts FOR SELECT USING (auth.uid() = user_id);
  END IF;
END $$;
-- payment_intents, webhook_events, refund_requests, profile_creation_failures: NO client access (service_role only via functions / admin). No SELECT policy = denied for anon/authenticated.

-- ============ HELPERS ============
CREATE OR REPLACE FUNCTION public.recalc_cached_credits(p_user_id UUID)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total INT;
BEGIN
  SELECT COALESCE(SUM(credits_remaining),0) INTO v_total
  FROM public.credit_batches
  WHERE user_id = p_user_id AND status = 'active' AND expires_at > NOW();
  UPDATE public.profiles SET speaking_credits_cached = v_total, updated_at = NOW() WHERE id = p_user_id;
  RETURN v_total;
END; $$;

-- ============ TRIGGER: handle_new_user (never aborts auth insert) ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, has_unique_bank, speaking_credits_cached) VALUES (NEW.id, FALSE, 0)
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO public.profile_creation_failures (user_id, error_text) VALUES (NEW.id, SQLERRM);
  END;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ FULFILLMENT ============
CREATE OR REPLACE FUNCTION public.fulfill_verified_payment(
  p_tx_ref TEXT,
  p_flw_transaction_id TEXT,
  p_paid_amount NUMERIC,
  p_paid_currency TEXT
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_intent RECORD;
  v_user_id UUID;
  v_balance INT;
  v_batch_id UUID;
BEGIN
  SELECT user_id INTO v_user_id FROM public.payment_intents WHERE tx_ref = p_tx_ref;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;

  -- Lock order: profiles -> payment_intents -> batches (v1.5.5 §6.3, v1.5.6 unchanged)
  PERFORM pg_advisory_xact_lock(hashtext('profiles:' || v_user_id::text));
  SELECT * INTO v_intent FROM public.payment_intents WHERE tx_ref = p_tx_ref FOR UPDATE;
  IF v_intent.status <> 'pending' THEN RETURN v_intent.status; END IF;

  -- 5 checks: tx_ref already matched by lookup, status successful checked by caller, now amount/currency/unique
  IF UPPER(p_paid_currency) <> UPPER(v_intent.expected_currency) OR p_paid_amount <> v_intent.expected_amount THEN
    UPDATE public.payment_intents SET status='fraud_flagged', paid_amount=p_paid_amount, paid_currency=UPPER(p_paid_currency) WHERE tx_ref=p_tx_ref;
    RETURN 'fraud_flagged';
  END IF;

  -- UNIQUE on flw_transaction_id is DB-enforced; check for different tx_ref
  IF EXISTS (SELECT 1 FROM public.payment_intents WHERE flw_transaction_id = p_flw_transaction_id AND tx_ref <> p_tx_ref) THEN
    UPDATE public.payment_intents SET status='fraud_flagged', paid_amount=p_paid_amount, paid_currency=UPPER(p_paid_currency) WHERE tx_ref=p_tx_ref;
    RETURN 'fraud_flagged';
  END IF;

  -- Ensure profile exists (trigger failure guard)
  INSERT INTO public.profiles (id, has_unique_bank, speaking_credits_cached) VALUES (v_user_id, FALSE, 0) ON CONFLICT (id) DO NOTHING;

  IF v_intent.unlocks_unique_bank THEN
    UPDATE public.profiles SET has_unique_bank = TRUE, updated_at = NOW() WHERE id = v_user_id;
  END IF;

  IF v_intent.credits_to_add > 0 THEN
    INSERT INTO public.credit_batches (user_id, payment_tx_ref, product_id, credits_total, credits_remaining, purchased_at, expires_at, status)
    VALUES (v_user_id, p_tx_ref, v_intent.product_id, v_intent.credits_to_add, v_intent.credits_to_add, NOW(), NOW() + INTERVAL '12 months', 'active')
    RETURNING id INTO v_batch_id;
    v_balance := public.recalc_cached_credits(v_user_id);
    INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id)
    VALUES (v_user_id, v_batch_id, p_tx_ref, v_intent.credits_to_add, 'purchase', v_balance, p_tx_ref)
    ON CONFLICT (user_id, reference_id, reason) DO NOTHING;
  ELSE
    PERFORM public.recalc_cached_credits(v_user_id);
  END IF;

  UPDATE public.payment_intents SET status='completed', flw_transaction_id=p_flw_transaction_id, paid_amount=p_paid_amount, paid_currency=UPPER(p_paid_currency), completed_at=NOW() WHERE tx_ref=p_tx_ref;
  RETURN 'completed';
EXCEPTION WHEN unique_violation THEN
  UPDATE public.payment_intents SET status='fraud_flagged' WHERE tx_ref=p_tx_ref;
  RETURN 'fraud_flagged';
END; $$;

-- ============ CONSUME (FIFO + attempt insert BEFORE Gemini) ============
CREATE OR REPLACE FUNCTION public.consume_speaking_credit(
  p_user_id UUID,
  p_attempt_id TEXT,
  p_task_type TEXT,
  p_prompt_text TEXT,
  p_audio_size INT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_existing RECORD;
  v_batch RECORD;
  v_balance INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('profiles:' || p_user_id::text));

  SELECT * INTO v_existing FROM public.speaking_attempts WHERE attempt_id = p_attempt_id AND user_id = p_user_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.status = 'completed' THEN
      RETURN jsonb_build_object('status','already_completed','attempt_id',p_attempt_id,'estimated_cefr',v_existing.estimated_cefr,'fluency_score',v_existing.fluency_score,'grammar_feedback',v_existing.grammar_feedback,'vocabulary_feedback',v_existing.vocabulary_feedback,'task_relevance',v_existing.task_relevance,'key_improvements',v_existing.key_improvements);
    END IF;
    IF v_existing.status = 'failed' THEN RETURN jsonb_build_object('status','failed','attempt_id',p_attempt_id); END IF;
    -- pending: mismatch check (v1.5.6 Fix 5)
    IF v_existing.task_type <> p_task_type OR v_existing.prompt_text <> p_prompt_text OR v_existing.audio_size <> p_audio_size THEN
      RETURN jsonb_build_object('status','mismatch','attempt_id',p_attempt_id);
    END IF;
    IF v_existing.processing_started_at IS NOT NULL AND v_existing.processing_started_at > NOW() - INTERVAL '45 seconds' THEN
      RETURN jsonb_build_object('status','processing','attempt_id',p_attempt_id);
    END IF;
    UPDATE public.speaking_attempts SET processing_started_at = NOW() WHERE attempt_id = p_attempt_id;
    RETURN jsonb_build_object('status','resume','attempt_id',p_attempt_id,'batch_id',v_existing.batch_id);
  END IF;

  -- No existing attempt: FIFO oldest-expiring active batch
  SELECT * INTO v_batch FROM public.credit_batches
  WHERE user_id = p_user_id AND status='active' AND expires_at > NOW() AND credits_remaining > 0
  ORDER BY expires_at ASC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','no_credits','attempt_id',p_attempt_id); END IF;

  UPDATE public.credit_batches SET credits_remaining = credits_remaining - 1 WHERE id = v_batch.id;

  INSERT INTO public.speaking_attempts (attempt_id, user_id, batch_id, task_type, prompt_text, audio_size, status, processing_started_at)
  VALUES (p_attempt_id, p_user_id, v_batch.id, p_task_type, p_prompt_text, p_audio_size, 'pending', NOW());

  v_balance := public.recalc_cached_credits(p_user_id);
  INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id)
  VALUES (p_user_id, v_batch.id, v_batch.payment_tx_ref, -1, 'evaluation', v_balance, p_attempt_id)
  ON CONFLICT (user_id, reference_id, reason) DO NOTHING;

  RETURN jsonb_build_object('status','ok','attempt_id',p_attempt_id,'batch_id',v_batch.id,'remaining',v_balance);
END; $$;

-- ============ RESTORE (grace reactivation, completed guard) ============
CREATE OR REPLACE FUNCTION public.restore_evaluation_credit(p_user_id UUID, p_attempt_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_attempt RECORD;
  v_batch RECORD;
  v_ledger RECORD;
  v_balance INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('profiles:' || p_user_id::text));
  SELECT * INTO v_attempt FROM public.speaking_attempts WHERE attempt_id = p_attempt_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_attempt.status = 'completed' THEN RETURN 'abort_completed'; END IF;
  IF v_attempt.status = 'failed' THEN RETURN 'already_failed'; END IF;

  SELECT * INTO v_ledger FROM public.credit_ledger WHERE user_id = p_user_id AND reference_id = p_attempt_id AND reason = 'evaluation' LIMIT 1;
  IF NOT FOUND THEN
    UPDATE public.speaking_attempts SET status='failed', completed_at=NOW() WHERE attempt_id=p_attempt_id;
    RETURN 'no_ledger';
  END IF;

  SELECT * INTO v_batch FROM public.credit_batches WHERE id = v_ledger.batch_id FOR UPDATE;
  IF NOT FOUND THEN
    UPDATE public.speaking_attempts SET status='failed', completed_at=NOW() WHERE attempt_id=p_attempt_id;
    RETURN 'no_batch';
  END IF;

  IF v_batch.status = 'active' THEN
    UPDATE public.credit_batches SET credits_remaining = credits_remaining + 1 WHERE id = v_batch.id;
    v_balance := public.recalc_cached_credits(p_user_id);
    INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id)
    VALUES (p_user_id, v_batch.id, v_batch.payment_tx_ref, 1, 'evaluation_restore', v_balance, p_attempt_id)
    ON CONFLICT (user_id, reference_id, reason) DO NOTHING;
    UPDATE public.speaking_attempts SET status='failed', completed_at=NOW() WHERE attempt_id=p_attempt_id;
    RETURN 'restored';
  END IF;

  IF v_batch.status = 'expired' AND v_batch.expires_at >= NOW() - INTERVAL '5 minutes' THEN
    -- v1.5.6 Fix: grace reactivation — usable for 5 min
    UPDATE public.credit_batches SET status='active', expires_at = NOW() + INTERVAL '5 minutes', credits_remaining = credits_remaining + 1 WHERE id = v_batch.id;
    v_balance := public.recalc_cached_credits(p_user_id);
    INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id)
    VALUES (p_user_id, v_batch.id, v_batch.payment_tx_ref, 1, 'evaluation_restore', v_balance, p_attempt_id)
    ON CONFLICT (user_id, reference_id, reason) DO NOTHING;
    UPDATE public.speaking_attempts SET status='failed', completed_at=NOW() WHERE attempt_id=p_attempt_id;
    RETURN 'restored_grace';
  END IF;

  -- Expired >5 min: no restore, log refund_failed_expired (delta 0 allowed for this reason)
  v_balance := public.recalc_cached_credits(p_user_id);
  INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id, reason_text)
  VALUES (p_user_id, v_batch.id, v_batch.payment_tx_ref, 0, 'refund_failed_expired', v_balance, p_attempt_id, 'Batch expired >5 min, no restore')
  ON CONFLICT (user_id, reference_id, reason) DO NOTHING;
  UPDATE public.speaking_attempts SET status='failed', completed_at=NOW() WHERE attempt_id=p_attempt_id;
  RETURN 'refund_failed_expired';
END; $$;

-- ============ EXPIRY JOB ============
CREATE OR REPLACE FUNCTION public.expire_credit_batches()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r RECORD;
  v_count INT := 0;
  v_balance INT;
  v_ref TEXT;
BEGIN
  FOR r IN SELECT * FROM public.credit_batches WHERE status='active' AND expires_at <= NOW() FOR UPDATE LOOP
    UPDATE public.credit_batches SET status='expired' WHERE id = r.id;
    v_balance := public.recalc_cached_credits(r.user_id);
    v_ref := 'expiry:' || r.id::text || ':' || extract(epoch from r.expires_at)::bigint::text;
    BEGIN
      INSERT INTO public.credit_ledger (user_id, batch_id, payment_tx_ref, delta, reason, balance_after, reference_id)
      VALUES (r.user_id, r.id, r.payment_tx_ref, -r.credits_remaining, 'expiry', v_balance, v_ref);
    EXCEPTION WHEN unique_violation THEN NULL; END;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.expire_pending_intents()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INT;
BEGIN
  UPDATE public.payment_intents SET status='expired' WHERE status='pending' AND expires_at <= NOW();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END; $$;

-- ============ GRANTS: service_role only, never PUBLIC / authenticated / anon ============
REVOKE ALL ON FUNCTION public.recalc_cached_credits(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fulfill_verified_payment(TEXT,TEXT,NUMERIC,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_speaking_credit(UUID,TEXT,TEXT,TEXT,INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.restore_evaluation_credit(UUID,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expire_credit_batches() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expire_pending_intents() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.recalc_cached_credits(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.fulfill_verified_payment(TEXT,TEXT,NUMERIC,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_speaking_credit(UUID,TEXT,TEXT,TEXT,INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_evaluation_credit(UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_credit_batches() TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_pending_intents() TO service_role;
-- handle_new_user is trigger-owned by postgres, no GRANT needed.