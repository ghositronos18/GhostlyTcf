-- GhostlyTCF Task A — private Listening audio, server-signed access only.
--
-- Apply manually in the Supabase SQL Editor. NEVER run `supabase db push`.
--
-- WHAT THIS LOCKS DOWN
--   * `listening-audio` is a private bucket: no public object URLs exist.
--   * anon/authenticated get no read AND no write path to that bucket, even if a
--     future broad storage policy is added — restrictive policies are ANDed with
--     every permissive policy, so they cannot be widened from elsewhere.
--   * the service role (server only) keeps full access. It bypasses RLS, so the
--     `/api/listening/audio-url` route can mint short-lived signed URLs without
--     any additional policy.
--   * browsers never upload directly; content imports run with the service role.
--
-- Safe to re-run.

begin;

-- ---------------------------------------------------------------------------
-- 1. Bucket stays private (create it only when the environment never had it).
-- ---------------------------------------------------------------------------
update storage.buckets
set public = false
where id = 'listening-audio';

insert into storage.buckets (id, name, public)
values ('listening-audio', 'listening-audio', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Remove any pre-existing client policy that targets this bucket.
--    (Storage RLS denies by default; this clears leftovers from earlier manual
--    experiments so the restrictive policies below are the only rules in play.)
-- ---------------------------------------------------------------------------
do $$
declare
  pol record;
begin
  for pol in
    select polname
    from pg_policy
    where polrelid = 'storage.objects'::regclass
      and (
        coalesce(pg_get_expr(polqual, polrelid), '') ilike '%listening-audio%'
        or coalesce(pg_get_expr(polwithcheck, polrelid), '') ilike '%listening-audio%'
      )
  loop
    execute format('drop policy %I on storage.objects', pol.polname);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Restrictive deny policies for client roles.
--    These grant nothing on their own; they guarantee that no permissive policy
--    can ever expose this bucket to anon or authenticated clients.
-- ---------------------------------------------------------------------------
drop policy if exists "listening_audio_client_read_denied" on storage.objects;
create policy "listening_audio_client_read_denied"
  on storage.objects as restrictive for select
  to anon, authenticated
  using (bucket_id <> 'listening-audio');

drop policy if exists "listening_audio_client_insert_denied" on storage.objects;
create policy "listening_audio_client_insert_denied"
  on storage.objects as restrictive for insert
  to anon, authenticated
  with check (bucket_id <> 'listening-audio');

drop policy if exists "listening_audio_client_update_denied" on storage.objects;
create policy "listening_audio_client_update_denied"
  on storage.objects as restrictive for update
  to anon, authenticated
  using (bucket_id <> 'listening-audio')
  with check (bucket_id <> 'listening-audio');

drop policy if exists "listening_audio_client_delete_denied" on storage.objects;
create policy "listening_audio_client_delete_denied"
  on storage.objects as restrictive for delete
  to anon, authenticated
  using (bucket_id <> 'listening-audio');

commit;

-- ---------------------------------------------------------------------------
-- VERIFICATION (read-only; run after applying)
-- ---------------------------------------------------------------------------
-- 1. The bucket must be private:
--      select id, public from storage.buckets where id = 'listening-audio';
--
-- 2. Only the four restrictive deny policies may reference the bucket, and no
--    permissive policy may target it:
--      select policyname, permissive, cmd, roles
--      from pg_policies
--      where schemaname = 'storage' and tablename = 'objects'
--        and (coalesce(qual, '') ilike '%listening-audio%'
--             or coalesce(with_check, '') ilike '%listening-audio%');
--
-- 3. A direct client fetch must fail; only a signed URL from
--    POST /api/listening/audio-url may play.
