-- GhostlyTCF PRD Lock v1.0: Writing attempts
--
-- WHY THIS FILE EXISTS
-- Writing practice had prompts and bookmarks but no persisted attempt, so a
-- learner could not draft, submit, lock, or review their own answer, and the
-- model answer was revealed with no submission gate.
--
-- WHAT IT DOES
--  - Additive only: one new table, one index, RLS, three owner policies, the
--    owner/service grants that make those policies reachable, and the standard
--    updated_at trigger.
--  - No existing table, column, policy, or grant is changed.
--  - `writing_prompts` and `content_versions` are untouched; the FK to
--    `writing_prompts(id)` mirrors how the rest of the content model works.
--
-- APPLY
-- Run this in the Supabase SQL Editor. Do NOT run `supabase db push`.
-- Idempotent: safe to re-run.

begin;

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
create table if not exists public.writing_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  prompt_id text not null references public.writing_prompts (id),
  content_version text not null,
  answer_text text not null default '',
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Lookup index
--    Start-or-resume always filters the exact (user, prompt, version) triple.
-- ---------------------------------------------------------------------------
create index if not exists writing_attempts_user_prompt_version_idx
  on public.writing_attempts (user_id, prompt_id, content_version);

-- ---------------------------------------------------------------------------
-- 3. updated_at trigger (same helper as test_attempts / writing_prompts)
-- ---------------------------------------------------------------------------
drop trigger if exists trg_writing_attempts_updated_at
  on public.writing_attempts;
create trigger trg_writing_attempts_updated_at
  before update on public.writing_attempts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security: owners only, no delete path
-- ---------------------------------------------------------------------------
alter table public.writing_attempts enable row level security;

drop policy if exists writing_attempts_select_own on public.writing_attempts;
create policy writing_attempts_select_own
  on public.writing_attempts
  for select
  using (auth.uid() = user_id);

drop policy if exists writing_attempts_insert_own on public.writing_attempts;
create policy writing_attempts_insert_own
  on public.writing_attempts
  for insert
  with check (auth.uid() = user_id);

drop policy if exists writing_attempts_update_own on public.writing_attempts;
create policy writing_attempts_update_own
  on public.writing_attempts
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 5. Grants
--    This project does not auto-expose new tables. RLS is the security
--    boundary, but the GRANT must exist for RLS to be evaluated at all.
--    authenticated: exactly what the three owner policies allow (no delete).
--    service_role: full DML, because the API routes use the service client.
-- ---------------------------------------------------------------------------
grant select, insert, update on public.writing_attempts to authenticated;
grant all on public.writing_attempts to service_role;

commit;
