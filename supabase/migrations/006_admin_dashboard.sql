-- GhostlyTCF Phase 5B — Admin Dashboard
-- Apply manually in Supabase SQL Editor. NEVER run supabase db push.

alter table public.questions
  add column if not exists exam text not null default 'TCF Canada',
  add column if not exists status text not null default 'draft',
  add column if not exists title text;

update public.questions q
set status='published'
where q.status='draft'
  and exists (
    select 1 from public.content_versions cv
    where cv.version=q.content_version and cv.status='published'
  );

update public.questions
set title=left(prompt_text,80)
where title is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'questions_exam_check' and conrelid = 'public.questions'::regclass) then
    alter table public.questions add constraint questions_exam_check
      check (exam in ('TCF Canada','TCF Tout Public','TEF Canada'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'questions_status_check' and conrelid = 'public.questions'::regclass) then
    alter table public.questions add constraint questions_status_check
      check (status in ('draft','needs_review','published','archived'));
  end if;
end $$;

create index if not exists idx_questions_admin_status_exam
  on public.questions(status, exam);
create index if not exists idx_questions_admin_module
  on public.questions(module);

create table if not exists public.question_flags (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references public.questions(id) on delete cascade,
  student_user_id uuid not null references auth.users(id) on delete cascade,
  student_answer text null,
  ai_score jsonb null,
  ai_explanation text null,
  student_note text null check (char_length(student_note) <= 500),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolution_reason text null,
  resolved_by text null,
  resolved_at timestamptz null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','succeeded','failed','refunded')),
  currency text not null check (currency in ('XAF','USD')),
  amount integer not null check (amount >= 0),
  method text not null check (method in ('mobile_money','card','other')),
  promo_code text null,
  provider_reference text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value integer not null check (discount_value >= 0),
  active boolean not null default true,
  starts_at timestamptz null,
  ends_at timestamptz null,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage_summaries (
  id uuid primary key default gen_random_uuid(),
  feature text not null check (feature in ('question_generation','writing_grading','speaking_session')),
  user_id uuid null references auth.users(id) on delete set null,
  token_in integer not null default 0 check (token_in >= 0),
  token_out integer not null default 0 check (token_out >= 0),
  estimated_cost numeric(12,6) not null default 0 check (estimated_cost >= 0),
  status text not null check (status in ('ok','timeout','invalid_json','error')),
  request_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists blocked_at timestamptz;

insert into public.admin_settings(key,value)
values ('guest_trial_enabled','{"enabled":true}'::jsonb),
       ('signup_enabled','{"enabled":true}'::jsonb)
 on conflict (key) do nothing;

create index if not exists idx_question_flags_status_created
  on public.question_flags(status, created_at desc);
create index if not exists idx_question_flags_student_created
  on public.question_flags(student_user_id, created_at desc);
create index if not exists idx_admin_audit_created
  on public.admin_audit_log(created_at desc);
create index if not exists idx_payments_status_created
  on public.payments(status, created_at desc);
create index if not exists idx_payments_user_created
  on public.payments(user_id, created_at desc);
create index if not exists idx_ai_usage_feature_created
  on public.ai_usage_summaries(feature, created_at desc);
create index if not exists idx_ai_usage_user_created
  on public.ai_usage_summaries(user_id, created_at desc);

alter table public.question_flags enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.payments enable row level security;
alter table public.promo_codes enable row level security;
alter table public.ai_usage_summaries enable row level security;
alter table public.admin_settings enable row level security;

revoke all on public.question_flags, public.admin_audit_log, public.payments, public.promo_codes, public.ai_usage_summaries, public.admin_settings
  from anon, authenticated;

grant all on public.question_flags, public.admin_audit_log, public.payments, public.promo_codes, public.ai_usage_summaries, public.admin_settings
  to service_role;

create or replace function public.minimum_promo_effective_price(
  p_base_minor integer,
  p_currency text,
  p_discount_type text,
  p_discount_value integer
) returns integer
language sql
immutable
as $$
  select case
    when p_discount_type = 'percent' then greatest(0, p_base_minor - (p_base_minor * least(greatest(p_discount_value,0),100) / 100))
    when p_discount_type = 'fixed' then greatest(0, p_base_minor - greatest(p_discount_value,0))
    else p_base_minor
  end;
$$;

revoke all on function public.minimum_promo_effective_price(integer,text,text,integer) from public, anon, authenticated;
grant execute on function public.minimum_promo_effective_price(integer,text,text,integer) to service_role;

create or replace function public.create_question_flag(
  p_question_id text,
  p_student_user_id uuid,
  p_student_answer text,
  p_ai_score jsonb,
  p_ai_explanation text,
  p_student_note text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_count integer;
begin
  select count(*) into v_count
  from public.question_flags
  where student_user_id=p_student_user_id
    and created_at > now()-interval '1 hour';
  if v_count >= 3 then
    return jsonb_build_object('status','rate_limited');
  end if;
  insert into public.question_flags(question_id,student_user_id,student_answer,ai_score,ai_explanation,student_note)
  values(p_question_id,p_student_user_id,p_student_answer,p_ai_score,p_ai_explanation,left(coalesce(p_student_note,''),500));
  return jsonb_build_object('status','created');
end;
$$;

revoke all on function public.create_question_flag(text,uuid,text,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.create_question_flag(text,uuid,text,jsonb,text,text) to service_role;
