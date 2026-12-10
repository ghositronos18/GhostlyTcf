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
  alter table public.questions add constraint questions_status_check_v12
    check (status in ('draft','published'));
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

create or replace function public.admin_edit_question(
  p_question_id text,
  p_expected_version integer,
  p_admin_email text,
  p_patch jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v public.questions%rowtype;
begin
  select * into v from public.questions where id=p_question_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if v.status='published' then
    return jsonb_build_object('status','revision_required','reason','Published items cannot be edited in place. Duplicate as a new Draft revision.');
  end if;
  if v.version<>p_expected_version then
    return jsonb_build_object('status','stale','reason','Content changed, reload and retry');
  end if;

  if coalesce(btrim(coalesce(p_patch->>'prompt_text',v.prompt_text)),'')='' then
    return jsonb_build_object('status','validation_failure','reason','Prompt text is required.');
  end if;
  if coalesce(btrim(coalesce(p_patch->>'correct_option_id',v.correct_option_id)),'')='' then
    return jsonb_build_object('status','validation_failure','reason','Correct answer is required.');
  end if;
  if coalesce(p_patch->'options_json',v.options_json) is null or jsonb_array_length(coalesce(p_patch->'options_json',v.options_json))<2 then
    return jsonb_build_object('status','validation_failure','reason','All required MCQ options are required.');
  end if;
  if coalesce(p_patch->>'correct_option_id',v.correct_option_id) not in (
    select option->>'id' from jsonb_array_elements(coalesce(p_patch->'options_json',v.options_json)) option
  ) then
    return jsonb_build_object('status','validation_failure','reason','Correct answer must match an option.');
  end if;
  if v.module='listening' and coalesce(btrim(coalesce(p_patch->>'audio_object_key',v.audio_object_key)),'')='' then
    return jsonb_build_object('status','validation_failure','reason','Listening audio is missing.');
  end if;

  if coalesce((p_patch->>'is_duplicate')::boolean,false)=true then
    if coalesce(p_patch->>'canonical_question_id','')='' or p_patch->>'canonical_question_id'=p_question_id then
      return jsonb_build_object('status','validation_failure','reason','Duplicate cannot reference itself and requires a canonical question.');
    end if;
    if not exists(select 1 from public.questions c where c.id=p_patch->>'canonical_question_id' and coalesce(c.is_duplicate,false)=false) then
      return jsonb_build_object('status','validation_failure','reason','Canonical question must exist and must not be a duplicate.');
    end if;
  end if;

  update public.questions
  set prompt_text=coalesce(p_patch->>'prompt_text',prompt_text),
      options_json=coalesce(p_patch->'options_json',options_json),
      correct_option_id=coalesce(p_patch->>'correct_option_id',correct_option_id),
      transcript_fr=case when p_patch ? 'transcript_fr' then p_patch->>'transcript_fr' else transcript_fr end,
      translation_en=case when p_patch ? 'translation_en' then p_patch->>'translation_en' else translation_en end,
      key_sentence=case when p_patch ? 'key_sentence' then p_patch->>'key_sentence' else key_sentence end,
      explanation_en=coalesce(p_patch->>'explanation_en',explanation_en),
      distractor_explanations=case when p_patch ? 'distractor_explanations' then p_patch->'distractor_explanations' else distractor_explanations end,
      vocabulary_json=case when p_patch ? 'vocabulary_json' then p_patch->'vocabulary_json' else vocabulary_json end,
      audio_object_key=case when p_patch ? 'audio_object_key' then p_patch->>'audio_object_key' else audio_object_key end,
      passage_text=case when p_patch ? 'passage_text' then p_patch->>'passage_text' else passage_text end,
      cefr_level=coalesce((p_patch->>'cefr_level')::cefr_level,cefr_level),
      exam=coalesce(p_patch->>'exam',exam),
      is_duplicate=coalesce((p_patch->>'is_duplicate')::boolean,is_duplicate),
      canonical_question_id=case when p_patch ? 'canonical_question_id' then nullif(p_patch->>'canonical_question_id','') else canonical_question_id end,
      version=version+1,
      updated_at=now()
  where id=p_question_id;

  insert into public.admin_audit_log(admin_email,action,target_type,target_id,old_status,new_status,mutation_type,content_version,created_at)
  values(p_admin_email,'question_edit','question',p_question_id,v.status,v.status,'edit',v.content_version,now());

  return jsonb_build_object('status','success','version',v.version+1);
end;
$$;

revoke all on function public.admin_edit_question(text,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.admin_edit_question(text,integer,text,jsonb) to service_role;

create or replace function public.admin_create_question(
  p_record jsonb,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_id text;
begin
  v_id:=p_record->>'id';
  if coalesce(v_id,'')='' then return jsonb_build_object('status','validation_failure','reason','Stable ID is required.'); end if;
  if p_record->>'module' not in ('listening','reading') then return jsonb_build_object('status','validation_failure','reason','Only Listening and Reading questions are supported.'); end if;
  if coalesce(p_record->>'exam','TCF Canada')<> 'TCF Canada' then return jsonb_build_object('status','validation_failure','reason','Only TCF Canada is supported.'); end if;
  if coalesce(btrim(p_record->>'prompt_text'),'')='' then return jsonb_build_object('status','validation_failure','reason','Prompt text is required.'); end if;
  if coalesce(btrim(p_record->>'correct_option_id'),'')='' then return jsonb_build_object('status','validation_failure','reason','Correct answer is required.'); end if;
  if p_record->'options_json' is null or jsonb_array_length(p_record->'options_json')<2 then return jsonb_build_object('status','validation_failure','reason','All required MCQ options are required.'); end if;
  if p_record->>'correct_option_id' not in (select option->>'id' from jsonb_array_elements(p_record->'options_json') option) then return jsonb_build_object('status','validation_failure','reason','Correct answer must match an option.'); end if;
  if p_record->>'module'='listening' and coalesce(btrim(p_record->>'audio_object_key'),'')='' then return jsonb_build_object('status','validation_failure','reason','Listening audio is missing.'); end if;
  if coalesce(btrim(p_record->>'explanation_en'),'')='' then return jsonb_build_object('status','validation_failure','reason','Explanation is required.'); end if;
  if coalesce((p_record->>'is_duplicate')::boolean,false)=true then
    if coalesce(p_record->>'canonical_question_id','')='' or p_record->>'canonical_question_id'=v_id then
      return jsonb_build_object('status','validation_failure','reason','Duplicate cannot reference itself and requires a canonical question.');
    end if;
    if not exists(select 1 from public.questions c where c.id=p_record->>'canonical_question_id' and coalesce(c.is_duplicate,false)=false) then
      return jsonb_build_object('status','validation_failure','reason','Canonical question must exist and must not be a duplicate.');
    end if;
  end if;

  if exists(select 1 from public.questions where id=v_id)
     or exists(select 1 from public.writing_prompts where id=v_id)
     or exists(select 1 from public.speaking_prompts where id=v_id) then
    return jsonb_build_object('status','duplicate_id','reason','Stable ID already exists.');
  end if;

  insert into public.questions(
    id,test_id,content_version,module,question_number,cefr_level,prompt_text,options_json,
    correct_option_id,transcript_fr,translation_en,key_sentence,explanation_en,
    distractor_explanations,vocabulary_json,audio_object_key,passage_text,
    is_duplicate,canonical_question_id,duplicate_frequency,preview_rank,
    exam,status,version,updated_at
  ) values (
    v_id,p_record->>'test_id',p_record->>'content_version',p_record->>'module',
    (p_record->>'question_number')::integer,(p_record->>'cefr_level')::cefr_level,
    p_record->>'prompt_text',coalesce(p_record->'options_json','[]'::jsonb),
    p_record->>'correct_option_id',p_record->>'transcript_fr',p_record->>'translation_en',p_record->>'key_sentence',
    p_record->>'explanation_en',p_record->'distractor_explanations',p_record->'vocabulary_json',
    p_record->>'audio_object_key',p_record->>'passage_text',
    coalesce((p_record->>'is_duplicate')::boolean,false),nullif(p_record->>'canonical_question_id',''),
    coalesce((p_record->>'duplicate_frequency')::integer,1),nullif(p_record->>'preview_rank','')::integer,
    coalesce(p_record->>'exam','TCF Canada'),'draft',1,now()
  );

  insert into public.admin_audit_log(admin_email,action,target_type,target_id,old_status,new_status,mutation_type,content_version,created_at)
  values(p_admin_email,'question_create','question',v_id,null,'draft','create',p_record->>'content_version',now());
  return jsonb_build_object('status','success','id',v_id,'status','draft');
end;
$$;

revoke all on function public.admin_create_question(jsonb,text) from public, anon, authenticated;
grant execute on function public.admin_create_question(jsonb,text) to service_role;
