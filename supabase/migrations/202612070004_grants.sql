-- GhostlyTCF table privilege grants (Phase 1 fix)
--
-- WHY THIS FILE EXISTS
-- Migrations 001-003 created tables and enabled RLS, but never issued any
-- TABLE-level GRANT. Only FUNCTION grants were present.
--
-- This Supabase project does not auto-expose new tables, so every REST call
-- failed one layer BELOW RLS with:
--     42501 permission denied for table products
-- (including service_role, which broke GET /api/health).
--
-- RLS is the security boundary; a GRANT is merely the precondition that lets
-- RLS be evaluated at all. Both are required.
--
-- WHAT THIS GRANTS
-- The minimum privileges implied by the policies in 002. Anything not listed
-- stays ungranted, so a future policy addition must come with its own grant.
--
-- Apply AFTER 001-003. Idempotent: safe to re-run.

begin;

-- ---------------------------------------------------------------------------
-- 1. Schema visibility (already default on Supabase; stated for portability)
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. anon  -> public product catalogue only (policy: products_select_active)
-- ---------------------------------------------------------------------------
grant select on public.products to anon;

-- ---------------------------------------------------------------------------
-- 3. authenticated -> exactly what the 002 policies allow
--    (every other table has RLS enabled with NO policy for these roles,
--     which is deny-all: grants below are never even reached)
-- ---------------------------------------------------------------------------
grant select on public.products to authenticated;

-- profiles: read own row; update ONLY three non-sensitive columns
grant select on public.profiles to authenticated;
grant update (phone_number, preferred_language, prep_goal) on public.profiles to authenticated;

-- read-only owner views
grant select on public.admin_roles        to authenticated;
grant select on public.ai_credit_balances to authenticated;
grant select on public.test_attempts      to authenticated;
grant select on public.guest_progress_merges to authenticated;
grant select on public.speaking_attempts  to authenticated;
grant select on public.orders             to authenticated;
grant select on public.transactions       to authenticated;
grant select on public.entitlements       to authenticated;
grant select on public.ai_credit_ledger   to authenticated;

-- bookmarks: full owner CRUD
grant select, insert, delete on public.bookmarks to authenticated;

-- speaking_attempts: owner may also delete their own audio records
grant delete on public.speaking_attempts to authenticated;

-- ---------------------------------------------------------------------------
-- 4. service_role -> full DML on every table (bypasses RLS by design).
--    This is what /api/health, the content loader, and the atomic RPCs use.
-- ---------------------------------------------------------------------------
grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- 5. Function privileges (re-stated so this file is self-contained)
-- ---------------------------------------------------------------------------
grant execute on function public.is_admin(uuid) to authenticated, service_role;

revoke all on function public.reserve_speaking_credit(uuid, text, smallint, text)
  from public, anon, authenticated;
grant execute on function public.reserve_speaking_credit(uuid, text, smallint, text)
  to service_role;

revoke all on function public.complete_speaking_evaluation(uuid, text, jsonb, text, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.complete_speaking_evaluation(uuid, text, jsonb, text, integer, text, timestamptz)
  to service_role;

revoke all on function public.release_speaking_credit(uuid, text)
  from public, anon, authenticated;
grant execute on function public.release_speaking_credit(uuid, text)
  to service_role;

revoke all on function public.fulfill_transaction_atomic(text, text, integer, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.fulfill_transaction_atomic(text, text, integer, text, jsonb)
  to service_role;

commit;

-- NOTE: all primary keys are UUID/TEXT, so no sequences exist and no sequence
-- grants are required. If a future migration introduces a serial/identity
-- column, it must also GRANT USAGE on that sequence to the relevant role.
