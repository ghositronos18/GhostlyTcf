-- GhostlyTCF Task B v1.2 — chunk 2: create + edit mutations.
--
-- Replaces the unsafe draft bodies that were appended to 007 but were NEVER
-- applied (only 007 lines 1-114 are live in the database). 007 now ends at the
-- publish RPC grant, so replaying 007 + 008 yields exactly what production runs.
--
-- Apply manually in the Supabase SQL Editor. NEVER run `supabase db push`.

-- ---------------------------------------------------------------------------
-- create: always Draft, never promotes, never upserts, audit failure rolls back
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_question(
  p_record jsonb,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id        text := nullif(btrim(coalesce(p_record->>'id','')), '');
  v_test_id   text := nullif(btrim(coalesce(p_record->>'test_id','')), '');
  v_cversion  text := nullif(btrim(coalesce(p_record->>'content_version','')), '');
  v_module    text := nullif(btrim(coalesce(p_record->>'module','')), '');
  v_exam      text := coalesce(nullif(btrim(coalesce(p_record->>'exam','')), ''), 'TCF Canada');
  v_cefr      text := nullif(btrim(coalesce(p_record->>'cefr_level','')), '');
  v_qnum_text text := nullif(btrim(coalesce(p_record->>'question_number','')), '');
  v_qnum      integer;
  v_options   jsonb := p_record->'options_json';
  v_dup_text  text := lower(nullif(btrim(coalesce(p_record->>'is_duplicate','')), ''));
  v_freq_text text := nullif(btrim(coalesce(p_record->>'duplicate_frequency','')), '');
  v_rank_text text := nullif(btrim(coalesce(p_record->>'preview_rank','')), '');
  v_canonical text := nullif(btrim(coalesce(p_record->>'canonical_question_id','')), '');
  v_extras    jsonb;
begin
  if p_admin_email is null or btrim(p_admin_email) = '' then
    return jsonb_build_object('status','validation_failure','reason','Admin identity is required.');
  end if;
  if v_id is null then
    return jsonb_build_object('status','validation_failure','reason','Stable ID is required.');
  end if;
  if v_module is null or v_module not in ('listening','reading') then
    return jsonb_build_object('status','validation_failure','reason','Only Listening and Reading questions are supported.');
  end if;
  if v_exam <> 'TCF Canada' then
    return jsonb_build_object('status','validation_failure','reason','Only TCF Canada is supported.');
  end if;
  if v_test_id is null or v_cversion is null then
    return jsonb_build_object('status','validation_failure','reason','Test ID and content version are required.');
  end if;
  if not exists (
    select 1 from public.tests t
    where t.id = v_test_id and t.content_version = v_cversion
  ) then
    return jsonb_build_object('status','validation_failure','reason','Test ID and content version must reference an existing test.');
  end if;

  -- Safe numeric parsing: never let a bad payload raise a cast error.
  if v_qnum_text is null or v_qnum_text !~ '^[0-9]{1,9}$' then
    return jsonb_build_object('status','validation_failure','reason','Question number must be a whole number.');
  end if;
  v_qnum := v_qnum_text::integer;
  if v_qnum < 1 then
    return jsonb_build_object('status','validation_failure','reason','Question number must be 1 or greater.');
  end if;
  if v_cefr is null or v_cefr not in ('A1','A2','B1','B2','C1','C2') then
    return jsonb_build_object('status','validation_failure','reason','CEFR level must be one of A1, A2, B1, B2, C1, C2.');
  end if;

  if coalesce(btrim(coalesce(p_record->>'prompt_text','')), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Prompt text is required.');
  end if;
  if v_options is null or jsonb_typeof(v_options) <> 'array' then
    return jsonb_build_object('status','validation_failure','reason','Options must be a list.');
  end if;
  if jsonb_array_length(v_options) < 2 then
    return jsonb_build_object('status','validation_failure','reason','At least two choices are required.');
  end if;
  if coalesce(btrim(coalesce(p_record->>'correct_option_id','')), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Correct answer is required.');
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_options) option
    where option->>'id' = p_record->>'correct_option_id'
  ) then
    return jsonb_build_object('status','validation_failure','reason','Correct answer must match an option.');
  end if;
  if coalesce(btrim(coalesce(p_record->>'explanation_en','')), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Explanation is required.');
  end if;
  if v_module = 'listening'
     and coalesce(btrim(coalesce(p_record->>'audio_object_key','')), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Listening audio is missing.');
  end if;

  if v_dup_text is not null and v_dup_text not in ('true','false') then
    return jsonb_build_object('status','validation_failure','reason','is_duplicate must be a boolean.');
  end if;
  if v_freq_text is not null
     and (v_freq_text !~ '^[0-9]{1,9}$' or v_freq_text::integer < 1) then
    return jsonb_build_object('status','validation_failure','reason','Duplicate frequency must be 1 or greater.');
  end if;
  if v_rank_text is not null
     and (v_rank_text !~ '^[0-9]{1,9}$' or v_rank_text::integer < 1) then
    return jsonb_build_object('status','validation_failure','reason','Preview rank must be 1 or greater.');
  end if;

  if coalesce(v_dup_text::boolean, false) then
    if v_canonical is null or v_canonical = v_id then
      return jsonb_build_object('status','validation_failure','reason','A duplicate needs a canonical question and cannot reference itself.');
    end if;
    if not exists (
      select 1 from public.questions c
      where c.id = v_canonical and coalesce(c.is_duplicate,false) = false
    ) then
      return jsonb_build_object('status','validation_failure','reason','Canonical question must exist and must not be a duplicate.');
    end if;
  elsif v_canonical is not null and not exists (
    select 1 from public.questions c where c.id = v_canonical
  ) then
    return jsonb_build_object('status','validation_failure','reason','Canonical question does not exist.');
  end if;

  if exists (select 1 from public.questions where id = v_id)
     or exists (select 1 from public.writing_prompts where id = v_id)
     or exists (select 1 from public.speaking_prompts where id = v_id) then
    return jsonb_build_object('status','duplicate_id','reason','Stable ID already exists.');
  end if;
  if exists (
    select 1 from public.questions q
    where q.test_id = v_test_id and q.question_number = v_qnum
  ) then
    return jsonb_build_object('status','conflict','reason','Question number is already used in this test.');
  end if;

  -- Optional JSON blocks: keep SQL NULL instead of a JSON null literal.
  v_extras := case
    when jsonb_typeof(p_record->'distractor_explanations') = 'null' then null
    else p_record->'distractor_explanations'
  end;

  begin
    insert into public.questions(
      id, test_id, content_version, module, question_number, cefr_level, title,
      prompt_text, options_json, correct_option_id,
      transcript_fr, translation_en, key_sentence, explanation_en,
      distractor_explanations, vocabulary_json, audio_object_key, passage_text,
      is_duplicate, canonical_question_id, duplicate_frequency, preview_rank,
      exam, status, version, updated_at
    ) values (
      v_id, v_test_id, v_cversion, v_module::public.exam_module, v_qnum,
      v_cefr::public.cefr_level,
      nullif(btrim(coalesce(p_record->>'title','')), ''),
      p_record->>'prompt_text', v_options, p_record->>'correct_option_id',
      nullif(btrim(coalesce(p_record->>'transcript_fr','')), ''),
      nullif(btrim(coalesce(p_record->>'translation_en','')), ''),
      nullif(btrim(coalesce(p_record->>'key_sentence','')), ''),
      p_record->>'explanation_en',
      v_extras,
      case
        when jsonb_typeof(p_record->'vocabulary_json') = 'null' then null
        else p_record->'vocabulary_json'
      end,
      nullif(btrim(coalesce(p_record->>'audio_object_key','')), ''),
      nullif(btrim(coalesce(p_record->>'passage_text','')), ''),
      coalesce(v_dup_text::boolean, false),
      v_canonical,
      coalesce(v_freq_text::integer, 1),
      v_rank_text::integer,
      v_exam, 'draft', 1, now()
    );

    insert into public.admin_audit_log(
      admin_email, action, target_type, target_id,
      old_status, new_status, mutation_type, content_version, created_at
    ) values (
      p_admin_email, 'question_create', 'question', v_id,
      null, 'draft', 'create', v_cversion, now()
    );
  exception
    when unique_violation then
      return jsonb_build_object('status','conflict','reason','Question number is already used in this test.');
    when foreign_key_violation then
      return jsonb_build_object('status','validation_failure','reason','A referenced test, content version or canonical question does not exist.');
    when check_violation then
      return jsonb_build_object('status','validation_failure','reason','A field violates a database constraint.');
    when others then
      return jsonb_build_object('status','storage_error','reason','Question could not be stored.');
  end;

  return jsonb_build_object('status','success','id',v_id,'question_status','draft','version',1);
end;
$$;

revoke all on function public.admin_create_question(jsonb,text) from public, anon, authenticated;
grant execute on function public.admin_create_question(jsonb,text) to service_role;

-- ---------------------------------------------------------------------------
-- edit: optimistic lock + historical-integrity lock based on real attempts
-- ---------------------------------------------------------------------------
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
declare
  v            public.questions%rowtype;
  v_patch      jsonb := coalesce(p_patch, '{}'::jsonb);
  v_attempts   integer := 0;
  v_cefr       text;
  v_exam       text;
  v_dup        boolean;
  v_dup_text   text;
  v_canonical  text;
  v_options    jsonb;
  v_audio      text;
  v_title      text;
begin
  if p_admin_email is null or btrim(p_admin_email) = '' then
    return jsonb_build_object('status','validation_failure','reason','Admin identity is required.');
  end if;
  if p_expected_version is null or p_expected_version < 1 then
    return jsonb_build_object('status','validation_failure','reason','Expected version is required.');
  end if;

  select * into v from public.questions where id = p_question_id for update;
  if not found then
    return jsonb_build_object('status','not_found');
  end if;
  if v.version <> p_expected_version then
    return jsonb_build_object('status','stale','reason','Content changed, reload and retry');
  end if;

  -- v1.2 fix #1: freeze only content that students have actually been served.
  -- `test_attempts` has no question_id, so the finest truthful scope is the
  -- (test_id, content_version) pair the question belongs to.
  if v.status = 'published' then
    select count(*) into v_attempts
    from public.test_attempts a
    where a.test_id = v.test_id
      and a.content_version = v.content_version;
    if v_attempts > 0 then
      return jsonb_build_object(
        'status','revision_required',
        'reason','This Published item has ' || v_attempts
               || ' past attempt(s) on test content version ' || v.content_version
               || '. Editing in place would rewrite history; unpublish and edit a new Draft revision instead.',
        'attempts', v_attempts
      );
    end if;
  end if;

  if v_patch ? 'exam' then
    v_exam := nullif(btrim(coalesce(v_patch->>'exam','')), '');
    if v_exam is null or v_exam <> 'TCF Canada' then
      return jsonb_build_object('status','validation_failure','reason','Only TCF Canada is supported.');
    end if;
  end if;

  if v_patch ? 'cefr_level' then
    v_cefr := nullif(btrim(coalesce(v_patch->>'cefr_level','')), '');
    if v_cefr is null or v_cefr not in ('A1','A2','B1','B2','C1','C2') then
      return jsonb_build_object('status','validation_failure','reason','CEFR level must be one of A1, A2, B1, B2, C1, C2.');
    end if;
  end if;

  if v_patch ? 'is_duplicate' then
    v_dup_text := lower(nullif(btrim(coalesce(v_patch->>'is_duplicate','')), ''));
    if v_dup_text is null or v_dup_text not in ('true','false') then
      return jsonb_build_object('status','validation_failure','reason','is_duplicate must be a boolean.');
    end if;
    v_dup := v_dup_text::boolean;
  end if;

  if coalesce(btrim(coalesce(v_patch->>'prompt_text', v.prompt_text)), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Prompt text is required.');
  end if;
  if coalesce(btrim(coalesce(v_patch->>'explanation_en', v.explanation_en)), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Explanation is required.');
  end if;

  v_options := case when v_patch ? 'options_json' then v_patch->'options_json' else v.options_json end;
  if v_options is null or jsonb_typeof(v_options) <> 'array' then
    return jsonb_build_object('status','validation_failure','reason','Options must be a list.');
  end if;
  if jsonb_array_length(v_options) < 2 then
    return jsonb_build_object('status','validation_failure','reason','At least two choices are required.');
  end if;
  if coalesce(btrim(coalesce(v_patch->>'correct_option_id', v.correct_option_id)), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Answer key is required.');
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_options) option
    where option->>'id' = coalesce(v_patch->>'correct_option_id', v.correct_option_id)
  ) then
    return jsonb_build_object('status','validation_failure','reason','Correct answer must match an option.');
  end if;

  v_audio := case
    when v_patch ? 'audio_object_key' then nullif(btrim(coalesce(v_patch->>'audio_object_key','')), '')
    else v.audio_object_key
  end;
  -- Only block an explicit clear. Drafts that predate the audio upload must stay
  -- editable (publishing is where a missing audio file is enforced).
  if v.module = 'listening' and (v_patch ? 'audio_object_key') and coalesce(btrim(v_audio), '') = '' then
    return jsonb_build_object('status','validation_failure','reason','Listening audio cannot be cleared.');
  end if;

  v_canonical := case
    when v_patch ? 'canonical_question_id' then nullif(btrim(coalesce(v_patch->>'canonical_question_id','')), '')
    else v.canonical_question_id
  end;
  if v_canonical = p_question_id then
    return jsonb_build_object('status','validation_failure','reason','A question cannot reference itself as canonical.');
  end if;
  if v_canonical is not null and not exists (
    select 1 from public.questions c where c.id = v_canonical
  ) then
    return jsonb_build_object('status','validation_failure','reason','Canonical question does not exist.');
  end if;
  if coalesce(v_dup, v.is_duplicate) then
    if v_canonical is null then
      return jsonb_build_object('status','validation_failure','reason','A duplicate needs a canonical question.');
    end if;
    if not exists (
      select 1 from public.questions c
      where c.id = v_canonical and coalesce(c.is_duplicate,false) = false
    ) then
      return jsonb_build_object('status','validation_failure','reason','Canonical question must exist and must not be a duplicate.');
    end if;
  end if;

  v_title := case
    when v_patch ? 'title' then nullif(btrim(coalesce(v_patch->>'title','')), '')
    else v.title
  end;

  begin
    update public.questions set
      title                 = v_title,
      prompt_text           = coalesce(v_patch->>'prompt_text', prompt_text),
      options_json          = v_options,
      correct_option_id     = coalesce(v_patch->>'correct_option_id', correct_option_id),
      explanation_en        = coalesce(v_patch->>'explanation_en', explanation_en),
      transcript_fr         = case when v_patch ? 'transcript_fr'
                                   then nullif(btrim(coalesce(v_patch->>'transcript_fr','')), '')
                                   else transcript_fr end,
      translation_en        = case when v_patch ? 'translation_en'
                                   then nullif(btrim(coalesce(v_patch->>'translation_en','')), '')
                                   else translation_en end,
      key_sentence          = case when v_patch ? 'key_sentence'
                                   then nullif(btrim(coalesce(v_patch->>'key_sentence','')), '')
                                   else key_sentence end,
      passage_text          = case when v_patch ? 'passage_text'
                                   then nullif(btrim(coalesce(v_patch->>'passage_text','')), '')
                                   else passage_text end,
      audio_object_key      = v_audio,
      distractor_explanations = case when v_patch ? 'distractor_explanations'
                                   then case when jsonb_typeof(v_patch->'distractor_explanations') = 'null'
                                             then null else v_patch->'distractor_explanations' end
                                   else distractor_explanations end,
      vocabulary_json       = case when v_patch ? 'vocabulary_json'
                                   then case when jsonb_typeof(v_patch->'vocabulary_json') = 'null'
                                             then null else v_patch->'vocabulary_json' end
                                   else vocabulary_json end,
      cefr_level            = coalesce(v_cefr::public.cefr_level, cefr_level),
      exam                  = coalesce(v_exam, exam),
      is_duplicate          = coalesce(v_dup, is_duplicate),
      canonical_question_id = v_canonical,
      version               = version + 1,
      updated_at            = now()
    where id = p_question_id;

    insert into public.admin_audit_log(
      admin_email, action, target_type, target_id,
      old_status, new_status, mutation_type, content_version, created_at
    ) values (
      p_admin_email, 'question_edit', 'question', p_question_id,
      v.status, v.status, 'edit', v.content_version, now()
    );
  exception
    when foreign_key_violation then
      return jsonb_build_object('status','validation_failure','reason','A referenced canonical question does not exist.');
    when check_violation then
      return jsonb_build_object('status','validation_failure','reason','A field violates a database constraint.');
    when others then
      return jsonb_build_object('status','storage_error','reason','Question could not be updated.');
  end;

  return jsonb_build_object(
    'status','success',
    'version',v.version + 1,
    'question_status',v.status,
    'attempts',v_attempts
  );
end;
$$;

revoke all on function public.admin_edit_question(text,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.admin_edit_question(text,integer,text,jsonb) to service_role;
