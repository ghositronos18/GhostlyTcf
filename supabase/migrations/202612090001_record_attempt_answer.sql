-- GhostlyTCF Step 6: record one attempt answer atomically.
--
-- WHY THIS FILE EXISTS
-- The Step 6 API needs a serialized read-modify-write on test_attempts.answers
-- so two concurrent submissions for the same question cannot both "win".
-- A row lock (`FOR UPDATE`) inside a single function is the smallest reliable
-- primitive; doing the same from the REST client would race.
--
-- WHAT IT DOES / DOES NOT DO
--  - Additive only: creates one FUNCTION.
--  - No table, column, policy, index, or existing grant is changed.
--  - The function is SECURITY DEFINER with a pinned search_path.
--  - Execute is granted ONLY to service_role. anon/authenticated cannot call it
--    directly, and test_attempts still has no authenticated write policy.
--
-- CONTRACT
--   recorded          -> selection stored
--   already_answered  -> a selection existed; first answer wins, nothing written
--   not_found         -> attempt does not exist or belongs to another user
--   not_in_progress   -> attempt is already completed
--   invalid_question  -> question is not part of this attempt's test version
--
-- Idempotent: safe to re-run.

begin;

create or replace function public.record_attempt_answer(
  p_attempt_id uuid,
  p_user_id uuid,
  p_question_id text,
  p_selected_option_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempt public.test_attempts%rowtype;
begin
  select *
    into v_attempt
    from public.test_attempts
   where id = p_attempt_id
     and user_id = p_user_id
   for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('status', 'not_in_progress');
  end if;

  -- Reject hostile/empty payloads before they can touch the JSON document.
  -- `jsonb_set` with a NULL path element would write SQL NULL and violate the
  -- NOT NULL constraint on `answers`.
  if p_question_id is null or p_selected_option_id is null then
    return jsonb_build_object('status', 'invalid_question');
  end if;

  -- Defence in depth: only questions from this attempt's exact content version
  -- may be recorded, so a client cannot poison `answers` with arbitrary keys.
  if not exists (
    select 1
      from public.questions q
     where q.id = p_question_id
       and q.test_id = v_attempt.test_id
       and q.content_version = v_attempt.content_version
  ) then
    return jsonb_build_object('status', 'invalid_question');
  end if;

  -- First answer wins: retries must not overwrite a stored selection.
  if v_attempt.answers ? p_question_id then
    return jsonb_build_object('status', 'already_answered');
  end if;

  update public.test_attempts
     set answers = jsonb_set(
           v_attempt.answers,
           array[p_question_id],
           jsonb_build_object(
             'selectedOptionId', p_selected_option_id,
             'answeredAt', now()
           ),
           true
         )
   where id = v_attempt.id;

  return jsonb_build_object('status', 'recorded');
end;
$$;

revoke all on function public.record_attempt_answer(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.record_attempt_answer(uuid, uuid, text, text)
  to service_role;

commit;
