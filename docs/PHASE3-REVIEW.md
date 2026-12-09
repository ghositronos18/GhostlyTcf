# Phase 3 — Guest Trial & Idempotent Account Merge

## Scope

Phase 3 adds a frictionless, server-authoritative guest trial for Listening, Reading, and Writing. It does not weaken Phase 2 answer-key protection.

## Guest identity

- The browser receives an HttpOnly, Secure-in-production, SameSite=Lax cookie containing a cryptographically random guest token.
- The token is signed with HMAC-SHA256 using `GUEST_TOKEN_SECRET` from server environment variables.
- The database stores only the HMAC-derived session identifier/hash, never the raw cookie or `GUEST_TOKEN_SECRET`.
- The cookie is preserved through email verification and OAuth callback redirects.

## Trial rules

- Listening/Reading: exactly one eligible session may be consumed. Consumption happens on successful start, while refreshing/resuming the same test remains allowed.
- Writing: the guest may have one Writing trial session and view up to three distinct prompt IDs. Refreshing the same prompt ID does not count. The fourth distinct ID triggers `trial_limit_reached` and the gate modal.
- Each guest session expires seven days after creation.
- Expiry is enforced for status, Listening/Reading, Writing, and merge operations.

## Abuse control

- `POST /api/guest/session` allows at most five guest-session creations per IP per hour.
- IP is represented only by a server-side HMAC-derived value in an abuse-control table and is checked atomically with session creation.
- `429 guest_session_rate_limited` is returned when the limit is exceeded.

## Storage and merge

- `guest_sessions` remains the source of truth for guest quota, selected test, writing prompt IDs, guest attempt snapshot, expiry, and completion state.
- The existing `test_attempts.guest_attempt_key` and `guest_progress_merges.guest_session_id` uniqueness constraints provide merge idempotency.
- Merge is an atomic database RPC: validate the guest session and current user, re-score selections against canonical content, create or reuse exactly one owned attempt, and create or reuse the merge record.
- Retried merge requests return the existing merged attempt without duplicate rows.
- A guest session may only be merged into the authenticated account that requested the merge.

## API contract

- `POST /api/guest/session`: create or return the active guest session and set the HMAC-signed cookie.
- `GET /api/guest/status`: return quota/expiry state and public module/test state only.
- `POST /api/guest/merge`: merge the current guest session into the signed-in user and return the merged attempt identifier.
- Existing Listening/Reading and Writing routes enforce guest quota server-side; client localStorage is UX-only and cannot grant access.
- Answer keys, transcripts, explanations, model answers, and unpublished content remain absent before submit/reveal.

## UI behavior

- Guest entry links into the public trial experience.
- The gate displays: “Create a Free Account to Continue & Save Your Progress.”
- The gate is triggered on a second Listening/Reading start or fourth distinct Writing prompt ID.
- After successful merge, the attempt appears once on `/dashboard/progress`.

## Validation

- Unit: state transitions, seven-day expiry, distinct Writing IDs, HMAC cookie derivation.
- Integration: quota denial, merge retry, wrong-user rejection, server re-score, and direct-route bypass prevention.
- RLS: `anon` and `authenticated` have no direct guest-table access; guest and merge mutations use service-role RPC paths only.
- E2E: guest trial → gate → sign-up/sign-in → merge → progress display.

## Explicitly deferred

- Distributed application caches, payment, unique-question entitlements, and speaking remain separate phases.
- Supabase SQL is applied manually through the SQL Editor; this phase does not run `supabase db push`.
