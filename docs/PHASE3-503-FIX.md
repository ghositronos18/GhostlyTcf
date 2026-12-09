# Phase 3 Guest Session 503 Fix

## Cause

`POST /api/guest/session` could return `503` without distinguishing missing guest signing configuration from missing Supabase server configuration. It now performs explicit configuration checks before calling Supabase and returns `guest_config_missing` when required environment variables are absent or invalid.

## Required environment variables

- `NEXT_PUBLIC_SUPABASE_URL`: live Supabase project URL, no `/rest/v1` suffix.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: Supabase publishable/browser key.
- `SUPABASE_SERVICE_ROLE_KEY`: canonical server-only Supabase secret key.
- `GUEST_TOKEN_SECRET`: random signing secret of at least 32 characters.

`SUPABASE_SECRET_KEY` remains accepted as a legacy alias for `SUPABASE_SERVICE_ROLE_KEY`. New deployments should use `SUPABASE_SERVICE_ROLE_KEY`.

## Local setup

Add the required names to `.env.local` with values obtained from the Supabase project and a locally generated random guest secret. Restart the Next.js development server after changing `.env.local`.

## Runtime behavior

- Missing or placeholder configuration returns HTTP `503` with code `guest_config_missing`.
- Development-only terminal logs list only missing variable names or RPC codes.
- Secret values are never included in API responses, terminal logs, docs, or source files.
- A Supabase RPC failure returns HTTP `503` with code `storage_error`; development logs include only the RPC name and Postgres/Supabase error code.

## Supabase SQL requirement

Before testing, apply `supabase/migrations/005_guest_trial.sql` exactly once through the Supabase SQL Editor. Do not run `supabase db push`.

## Verification

- Run `npm test`.
- Run `npm run typecheck`.
- Start the app and call `POST /api/guest/session`.
- In a fully configured local environment, the response is `201` and sets the HttpOnly guest cookie.
