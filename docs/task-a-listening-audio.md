# Task A — private Listening audio

Listening playback is server-signed and attempt-bound. Browsers never see the
bucket, never hold a storage key, and never upload.

## Contract

- Bucket `listening-audio` is **private** (migration
  `009_task_a_listening_audio.sql`). It has no permissive policy for `anon` or
  `authenticated`; four restrictive policies deny them read/write, so a later
  broad storage policy cannot open it by accident. The service role bypasses RLS
  and is the only writer.
- Object keys are fixed by the content:

  | Question | Object key |
  | --- | --- |
  | `q-list-01-01` (A2 — point relais) | `listening/q-list-01-01-2026.12.07-starter.mp3` |
  | `q-list-01-02` (B1 — réunion déplacée) | `listening/q-list-01-02-2026.12.07-starter.mp3` |

- Playback: `POST /api/listening/audio-url` with
  `{ "attemptId": "<uuid>", "audioObjectKey": "<key>" }`.
  - The caller must own the attempt: a signed-in user's `test_attempts` row, or
    an active guest session's `guest_attempt`.
  - The attempt must belong to the same `test_id` and `content_version` as the
    question behind that audio key, and be `in_progress` or `completed`.
  - Every rejection (wrong key, foreign attempt, unknown version) returns the
    same `404 audio_not_found`; the route never confirms which check failed.
  - Success returns `{ "url": "<signed url>" }` only, with `no-store` and a
    900-second TTL. Other codes: `403 cross_origin_request`,
    `401 unauthenticated`, `503 storage_error`.
- Completed attempts keep review playback: the runner fetches the signed URL for
  old attempts too, and an old attempt plays the old version's audio because the
  attempt's `content_version` wins over "currently published".

## Uploading the recordings (service role, no browser path)

The recordings must exist before a Listening question can pass publish
validation — the RPC rejects Listening without `audio_object_key` with
`Listening audio is missing.`

1. Put the two files in a folder, named after the question id:

   ```
   audio/q-list-01-01.mp3
   audio/q-list-01-02.mp3
   ```

   Each must be MP3 and ≤ 5 MB.

2. Set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `.env.local` (or
   the environment). The secret key is server-only; never prefix it with
   `NEXT_PUBLIC_`, never paste it into a commit, a screenshot, or a chat.

3. Preview, then upload:

   ```bash
   npm run upload:listening-audio -- --source-dir ./audio --dry-run
   npm run upload:listening-audio -- --source-dir ./audio
   ```

   The script only ever writes the two fixed keys above. It validates every file
   (extension, non-empty, ≤ 5 MB) before uploading any of them, and refuses to
   overwrite an existing object unless `--overwrite` is given. Exit codes:
   `0` success, `1` validation/upload failure, `2` not configured. It never
   prints the project URL or keys.

4. Point each question at its key. In the admin editor set `audio_object_key`
   to the exact value from the table above, or do it through the admin API. The
   import catalogue keeps `audioObjectKey: null` until the files exist; setting
   the key is a deliberate admin action, not part of the import.

## Applying migration 009

Apply `supabase/migrations/009_task_a_listening_audio.sql` manually in the
Supabase SQL Editor — **never** `supabase db push`. It is idempotent and safe to
re-run. It creates the private bucket if missing, drops any permissive client
policy that names the bucket, and adds the four restrictive deny policies (no
data change to `questions` or `test_attempts`; both questions stay `draft`).

After applying, verify read-only:

```sql
-- 1. bucket must be private
select id, public from storage.buckets where id = 'listening-audio';

-- 2. only the four restrictive deny policies reference the bucket
select policyname, permissive, cmd, roles
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (coalesce(qual, '') ilike '%listening-audio%'
       or coalesce(with_check, '') ilike '%listening-audio%');
```

A direct client fetch of an object URL must fail; only a signed URL from
`POST /api/listening/audio-url` plays.
