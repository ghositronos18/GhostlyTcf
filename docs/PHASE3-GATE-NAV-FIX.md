# Phase 3 Gate Navigation Fix

## Fixed UI locations

- `src/components/practice/GuestGateModal.tsx`: primary CTA now opens the existing `/signin` auth page in signup mode with `next=/dashboard/progress`; no guest cookie or localStorage value is cleared.
- Secondary CTA now links to `/signin?mode=signin&next=/dashboard/progress`.
- Close/X only calls `onClose`, leaving the results page unchanged and never restarting the test.
- `src/components/listening/ListeningRunner.tsx` and `src/components/reading/ListeningRunner.tsx` now render `GuestGateModal` in both active and completed branches, so blocked retake opens the gate from results pages.

## Auth route

The repository has `/signin` only, not `/signup`. The sign-in form now accepts `mode=signup` or `mode=signin` and initializes in the requested mode.

## Post-auth merge

- Password sign-in calls `POST /api/guest/merge` before navigating to `next=/dashboard/progress`.
- Password signup with an immediate session calls the merge endpoint before navigation.
- Email verification and OAuth callback continue to merge through `/api/auth/callback` and then redirect to the requested progress route.
- Merge remains idempotent; retry/reload cannot duplicate a guest attempt.

## Server gate behavior

- Logged-out retake requests continue through the same guest start path and receive `403 trial_limit_reached` after a completed guest attempt.
- `usePracticeAttempt` opens `GuestGateModal` for that response code.
- Authenticated retake remains unchanged and unlimited.

## Validation

- Added unit coverage for create-account/sign-in links, completed runner gate rendering, and completed guest retake denial.
- Run `npm test`, `npm run typecheck`, and `npm run build` before deployment.
