-- GhostlyTCF Initial Server-Side Product Catalogue Seed (Phase 1)

INSERT INTO public.products (code, name, description, amount_minor, currency, product_type, quantity, is_active, version)
VALUES
  (
    'unique_bank_unlock',
    'Unique Questions — Permanent Unlock',
    'Permanent one-time unlock for the deduplicated, CEFR-filtered (A1-C2) Listening and Reading question bank.',
    3000,
    'XAF',
    'entitlement',
    NULL,
    TRUE,
    1
  ),
  (
    'ai_token_pack_5',
    'AI Speaking Pack (5 Evaluations)',
    '5 prepaid AI Speaking evaluation credits for Tache 1, 2, or 3.',
    1000,
    'XAF',
    'ai_credits',
    5,
    TRUE,
    1
  ),
  (
    'ai_token_pack_15',
    'AI Speaking Pack (15 Evaluations)',
    '15 prepaid AI Speaking evaluation credits for Tache 1, 2, or 3.',
    2500,
    'XAF',
    'ai_credits',
    15,
    TRUE,
    1
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  amount_minor = EXCLUDED.amount_minor,
  currency = EXCLUDED.currency,
  product_type = EXCLUDED.product_type,
  quantity = EXCLUDED.quantity,
  is_active = EXCLUDED.is_active;
