# Phase 3 Retake Bypass Fix 2

## Reproduced bypass

A logged-out Reading guest could finish a test, then use `CompletionSummary` → `Retake test`. The shared practice hook called `POST /api/attempts`, and the previous guest RPC reset the saved guest attempt to `in_progress`, so the frontend could start the test again.

## Restart and retake paths audited

- Listening: `src/components/listening/ListeningRunner.tsx` passes `retake` into `CompletionSummary`.
- Reading: `src/components/reading/ReadingRunner.tsx` passes `retake` into `CompletionSummary`.
- Listening/Reading shared state: `src/components/practice/usePracticeAttempt.ts` owns `retake` and calls `POST /api/attempts`.
- Listening/Reading completion UI: `src/components/practice/CompletionSummary.tsx` renders the `Retake test` button.
- Listening/Reading start: `src/app/api/attempts/route.ts` dispatches guest starts to `consume_guest_listening_reading`.
- Listening/Reading resume: `src/app/api/attempts/[attemptId]/route.ts` reads the guest snapshot from `guest_session_status`.
- Listening/Reading submit/complete: `src/app/api/attempts/[attemptId]/answers/route.ts` and `src/app/api/attempts/[attemptId]/complete/route.ts` update guest state.
- Guest RPC: `supabase/migrations/005_guest_trial.sql` owns `consume_guest_listening_reading` quota state.
- Writing reveal: `src/app/api/writing/prompts/[promptId]/model-answer/route.ts` calls `consume_guest_writing`; `src/components/writing/ModelAnswerPanel.tsx` shows the gate on `403 trial_limit_reached`.
- No separate Writing restart/reset button was found. Existing prompt reveal/hide state is view-state only and does not restart a test.

## Changes made

- The guest listening/reading snapshot now distinguishes `in_progress` from `completed`.
- Refresh/resume of the same `in_progress` guest attempt is allowed and preserves saved answers.
- Retake after the guest snapshot is `completed` is denied with `trial_limit_reached`.
- Starting a different Listening/Reading test or switching modules is denied after consumption.
- The guest start helper checks the server snapshot before creating any new attempt and denies completed retakes before a reset.
- The frontend shared retake handler already returns the `403 trial_limit_reached` gate state, and no client-only guest reset remains in the retake path.
- Authenticated users still use the existing unlimited `startAttempt` flow; guest checks apply only in the logged-out branch.
- Added unit coverage for completed guest retake and same-attempt in-progress resume.

## SQL application

Apply the updated `supabase/migrations/005_guest_trial.sql` manually through Supabase SQL Editor when the live RPC is updated. Do not run `supabase db push`. The route/API code also checks the `completed` guest snapshot locally before a second start.
