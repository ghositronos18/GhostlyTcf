-- GhostlyTCF Task B v1.2 — revisions, optimistic locking, and atomic publish audit.
-- Apply manually in Supabase SQL Editor. NEVER run supabase db push.

alter table public.questions
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

alter table public.writing_prompts
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

alter table public.speaking_prompts
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (select 1 from pg_constraint where conname='questions_status_check' and conrelid='public.questions'::regclass) then
    alter table public.questions drop constraint questions_status_check;
  end if;
  if not exists (select 1 from pg_constraint where conname='questions_status_check_v12' and conrelid='public.questions'::regclass) then
    alter table public.questions add constraint questions_status_check_v12
      check (status in ('draft','published'));
  end if;
end $$;

alter table public.admin_audit_log
  add column if not exists old_status text,
  add column if not exists new_status text,
  add column if not exists mutation_type text,
  add column if not exists content_version text;

create or replace function public.publish_question_with_audit(
  p_question_id text,
  p_expected_version integer,
  p_target_status text,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.questions%rowtype;
  v_action text;
begin
  if p_target_status not in ('draft','published') then
    return jsonb_build_object('status','validation_failure','reason','Only draft and published are allowed.');
  end if;

  select * into v
  from public.questions
  where id=p_question_id
  for update;

  if not found then
    return jsonb_build_object('status','not_found');
  end if;
  if v.version <> p_expected_version then
    return jsonb_build_object('status','stale','reason','Content changed, reload and retry');
  end if;
  if v.status = p_target_status then
    return jsonb_build_object('status','already_applied','old_status',v.status,'new_status',p_target_status,'version',v.version);
  end if;

  if p_target_status='published' then
    if coalesce(btrim(v.prompt_text),'')='' then
      return jsonb_build_object('status','validation_failure','reason','Prompt text is required.');
    end if;
    if coalesce(btrim(v.correct_option_id),'')='' then
      return jsonb_build_object('status','validation_failure','reason','Correct answer is required.');
    end if;
    if v.options_json is null or jsonb_array_length(v.options_json) < 2 then
      return jsonb_build_object('status','validation_failure','reason','All required MCQ options are required.');
    end if;
    if v.correct_option_id not in (
      select option->>'id' from jsonb_array_elements(v.options_json) option
    ) then
      return jsonb_build_object('status','validation_failure','reason','Correct answer must match an option.');
    end if;
    if v.module='listening' and coalesce(btrim(v.audio_object_key),'')='' then
      return jsonb_build_object('status','validation_failure','reason','Listening audio is missing.');
    end if;
  end if;

  v_action := 'question_' || p_target_status;

  update public.questions
  set status=p_target_status,
      version=version+1,
      updated_at=now()
  where id=p_question_id;

  insert into public.admin_audit_log(
    admin_email, action, target_type, target_id, old_status, new_status,
    mutation_type, content_version, created_at
  ) values (
    p_admin_email,
    v_action,
    'question',
    p_question_id,
    v.status,
    p_target_status,
    'publish_transition',
    v.content_version,
    now()
  );

  return jsonb_build_object('status','success','old_status',v.status,'new_status',p_target_status,'version',v.version+1);
end;
$$;

revoke all on function public.publish_question_with_audit(text,integer,text,text) from public, anon, authenticated;
grant execute on function public.publish_question_with_audit(text,integer,text,text) to service_role;
