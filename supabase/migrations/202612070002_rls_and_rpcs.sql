-- GhostlyTCF Row Level Security & Atomic RPCs (Phase 1)

-- 1. Enable RLS on ALL exposed tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.writing_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speaking_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_progress_merges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speaking_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 2. Admin helper (trusted server-controlled table, never user_metadata)
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles
    WHERE user_id = p_user_id
      AND revoked_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin(UUID) TO authenticated, service_role;

-- 3. RLS Policies
-- profiles: read own row; update ONLY permitted columns
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "profiles_update_own_permitted"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (phone_number, preferred_language, prep_goal) ON public.profiles TO authenticated;

-- admin_roles: user can only inspect their own role status
CREATE POLICY "admin_roles_select_own"
  ON public.admin_roles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ai_credit_balances: read-only for owner (mutations exclusively via service_role RPCs)
CREATE POLICY "ai_credit_balances_select_own"
  ON public.ai_credit_balances FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- content tables (content_versions, tests, questions, writing_prompts, speaking_prompts):
-- ZERO public/authenticated SELECT policies -> forces all reads through server DTO endpoints,
-- preventing answer-key, transcript, and model-answer scraping via Supabase REST API.

-- test_attempts: read own rows only (server validates scores & inserts via service_role)
CREATE POLICY "test_attempts_select_own"
  ON public.test_attempts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- guest_progress_merges: read own rows only
CREATE POLICY "guest_progress_merges_select_own"
  ON public.guest_progress_merges FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- bookmarks: full owner CRUD
CREATE POLICY "bookmarks_select_own"
  ON public.bookmarks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "bookmarks_insert_own"
  ON public.bookmarks FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "bookmarks_delete_own"
  ON public.bookmarks FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- speaking_attempts: read & delete own rows (server creates/updates via service_role)
CREATE POLICY "speaking_attempts_select_own"
  ON public.speaking_attempts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "speaking_attempts_delete_own"
  ON public.speaking_attempts FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- products: public read of active catalog
CREATE POLICY "products_select_active"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

-- orders, transactions, entitlements, ai_credit_ledger: owner read-only
CREATE POLICY "orders_select_own"
  ON public.orders FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "transactions_select_own"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "entitlements_select_own"
  ON public.entitlements FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "ai_credit_ledger_select_own"
  ON public.ai_credit_ledger FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 4. Atomic Credit Reservation, Completion, Release & Payment Fulfilment RPCs
CREATE OR REPLACE FUNCTION public.reserve_speaking_credit(
  p_user_id UUID,
  p_prompt_id TEXT,
  p_tache SMALLINT,
  p_idempotency_key TEXT
)
RETURNS TABLE (
  attempt_id UUID,
  attempt_status public.speaking_status,
  remaining_balance INTEGER,
  is_replay BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.speaking_attempts%ROWTYPE;
  v_balance INTEGER;
  v_attempt_id UUID;
BEGIN
  SELECT * INTO v_existing
  FROM public.speaking_attempts
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    SELECT balance INTO v_balance FROM public.ai_credit_balances WHERE user_id = p_user_id;
    RETURN QUERY SELECT v_existing.id, v_existing.status, COALESCE(v_balance, 0), TRUE;
    RETURN;
  END IF;

  INSERT INTO public.ai_credit_balances (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.ai_credit_balances
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance < 1 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ai_credit_balances
  SET balance = balance - 1
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.speaking_attempts (user_id, tache, prompt_id, status, idempotency_key)
  VALUES (p_user_id, p_tache, p_prompt_id, 'processing', p_idempotency_key)
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.ai_credit_ledger (
    user_id, event_type, delta, speaking_attempt_id, idempotency_key, reason
  ) VALUES (
    p_user_id, 'reserve', -1, v_attempt_id, 'reserve:' || p_user_id::TEXT || ':' || p_idempotency_key, 'AI Speaking evaluation reservation'
  );

  RETURN QUERY SELECT v_attempt_id, 'processing'::public.speaking_status, v_balance, FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_speaking_evaluation(
  p_attempt_id UUID,
  p_transcript TEXT,
  p_feedback_json JSONB,
  p_model_id TEXT,
  p_tokens_used INTEGER,
  p_audio_path TEXT DEFAULT NULL,
  p_audio_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.speaking_attempts
  SET
    transcript = p_transcript,
    feedback_json = p_feedback_json,
    model_id = p_model_id,
    tokens_used = p_tokens_used,
    audio_storage_path = p_audio_path,
    audio_expires_at = p_audio_expires_at,
    status = 'successful'
  WHERE id = p_attempt_id AND status = 'processing';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_PROCESSING' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_speaking_credit(
  p_attempt_id UUID,
  p_reason TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_balance INTEGER;
BEGIN
  UPDATE public.speaking_attempts
  SET status = 'failed', failure_reason = p_reason
  WHERE id = p_attempt_id AND status = 'processing'
  RETURNING user_id INTO v_user_id;

  IF NOT FOUND THEN
    SELECT user_id INTO v_user_id FROM public.speaking_attempts WHERE id = p_attempt_id;
    SELECT balance INTO v_balance FROM public.ai_credit_balances WHERE user_id = v_user_id;
    RETURN COALESCE(v_balance, 0);
  END IF;

  UPDATE public.ai_credit_balances
  SET balance = balance + 1
  WHERE user_id = v_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.ai_credit_ledger (
    user_id, event_type, delta, speaking_attempt_id, idempotency_key, reason
  ) VALUES (
    v_user_id, 'release', 1, p_attempt_id, 'release:' || p_attempt_id::TEXT, p_reason
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN v_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.fulfill_transaction_atomic(
  p_tx_ref TEXT,
  p_provider_transaction_id TEXT,
  p_amount_minor INTEGER,
  p_currency TEXT,
  p_provider_response JSONB
)
RETURNS TABLE (
  fulfilled BOOLEAN,
  already_fulfilled BOOLEAN,
  user_id UUID,
  product_code TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_product public.products%ROWTYPE;
BEGIN
  SELECT * INTO v_tx
  FROM public.transactions
  WHERE tx_ref = p_tx_ref
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRANSACTION_NOT_FOUND' USING ERRCODE = 'P0003';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_tx.order_id FOR UPDATE;
  SELECT * INTO v_product FROM public.products WHERE id = v_order.product_id;

  IF v_tx.status = 'successful' THEN
    RETURN QUERY SELECT TRUE, TRUE, v_tx.user_id, v_product.code;
    RETURN;
  END IF;

  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'TRANSACTION_NOT_PENDING' USING ERRCODE = 'P0004';
  END IF;

  IF v_tx.amount_minor <> p_amount_minor OR v_tx.currency <> p_currency THEN
    RAISE EXCEPTION 'TRANSACTION_AMOUNT_OR_CURRENCY_MISMATCH' USING ERRCODE = 'P0005';
  END IF;

  UPDATE public.transactions
  SET
    status = 'successful',
    provider_transaction_id = p_provider_transaction_id,
    verified_at = NOW(),
    provider_response = p_provider_response
  WHERE id = v_tx.id;

  UPDATE public.orders
  SET status = 'paid'
  WHERE id = v_order.id;

  IF v_product.product_type = 'entitlement' THEN
    INSERT INTO public.entitlements (user_id, entitlement_code, source_transaction_id)
    VALUES (v_tx.user_id, v_product.code, v_tx.id)
    ON CONFLICT DO NOTHING;
  ELSIF v_product.product_type = 'ai_credits' THEN
    INSERT INTO public.ai_credit_balances (user_id, balance)
    VALUES (v_tx.user_id, v_product.quantity)
    ON CONFLICT (user_id) DO UPDATE
    SET balance = public.ai_credit_balances.balance + EXCLUDED.balance;

    INSERT INTO public.ai_credit_ledger (
      user_id, event_type, delta, transaction_id, idempotency_key, reason
    ) VALUES (
      v_tx.user_id, 'purchase', v_product.quantity, v_tx.id, 'tx:' || v_tx.id::TEXT, 'Flutterwave purchase: ' || v_product.code
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN QUERY SELECT TRUE, FALSE, v_tx.user_id, v_product.code;
END;
$$;

-- Revoke execution from unprivileged roles on all atomic financial/credit RPCs
REVOKE ALL ON FUNCTION public.reserve_speaking_credit(UUID, TEXT, SMALLINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_speaking_credit(UUID, TEXT, SMALLINT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.complete_speaking_evaluation(UUID, TEXT, JSONB, TEXT, INTEGER, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_speaking_evaluation(UUID, TEXT, JSONB, TEXT, INTEGER, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.release_speaking_credit(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_speaking_credit(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.fulfill_transaction_atomic(TEXT, TEXT, INTEGER, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_transaction_atomic(TEXT, TEXT, INTEGER, TEXT, JSONB) TO service_role;
