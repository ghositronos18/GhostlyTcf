# Phase 3 Summary — Guest Trial & Idempotent Account Merge

## Implemented

- Finalized guest-trial design and security rules.
- Added HMAC-SHA256 guest cookie helpers and `GUEST_TOKEN_SECRET` configuration placeholder.
- Added guest session, status, and merge API route handlers.
- Added server-authoritative Listening/Reading guest trial enforcement and guest attempt snapshot storage.
- Added distinct-prompt Writing quota enforcement for model-answer reveals.
- Added guest gate UI copy and entry CTA.
- Added auth callback guest-progress merge after successful sign-in.
- Added guest cookie unit coverage.

## SQL Editor migration

- File: `supabase/migrations/005_guest_trial.sql`
- Apply exactly once in Supabase Dashboard → SQL Editor.
- Do not run `supabase db push`.
- Set `GUEST_TOKEN_SECRET` locally to a random value of at least 32 characters before testing guest APIs.
- Existing database data and migrations are not modified by this summary file.

## Required checks

1. Paste `005_guest_trial.sql` into SQL Editor and run once.
2. Set `GUEST_TOKEN_SECRET` in `.env.local` (never commit it).
3. Restart `npm run dev`.
4. Test `POST /api/guest/session`, status, trial start, Writing reveal limits, merge, and retry merge.
5. Run `npm test`, `npm run typecheck`, and `npm run build`.

## Validation

- Vitest: 162 tests passed.
- TypeScript: `tsc --noEmit` passed.
- Production build: Next.js build passed.

## Security verification before production

- Confirm `.env.local` remains untracked and absent from GitHub.
- Confirm no answer keys are present in unauthenticated pre-submit payloads.
- Confirm `anon` and `authenticated` cannot directly read or mutate guest tables.
- Confirm live SQL migration was applied manually in SQL Editor only.
