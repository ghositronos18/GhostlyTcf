# Practice attempts API (Phase 2, Step 6)

Server-side attempt lifecycle for **Listening** and **Reading** practice.
Writing/Speaking are not part of this step.

All routes return JSON with `Cache-Control: no-store`. Errors use a stable
shape so the UI can branch on `error.code`:

```json
{ "error": { "code": "unanswered_questions", "message": "...", "details": { } } }
```

## Authentication

Every route requires a signed-in Supabase user (`test_attempts.user_id` is
`NOT NULL`). There are no guest attempts in this step — guest scoring stays
client-side until the Step 3 merge flow.

| Situation | Status | `code` |
| --- | --- | --- |
| No session | 401 | `unauthenticated` |
| Supabase auth not configured | 503 | `service_unavailable` |
| Service-role key missing | 503 | `service_unavailable` |
| Cross-origin `POST` (`Origin` mismatch) | 403 | `cross_origin_request` |

## Endpoints

### `POST /api/attempts`

Body: `{ "testId": "listening-starter-1" }` (strict — unknown keys are rejected).

- Only **published** content versions are playable.
- Reuses an open `in_progress` attempt for the same user + test + content
  version instead of creating a duplicate.
- Response `201` when an attempt was created, `200` when one was resumed.

```json
{
  "attempt": {
    "id": "…uuid…",
    "module": "listening",
    "testId": "listening-starter-1",
    "contentVersion": "2026.12.07-starter",
    "status": "in_progress",
    "score": 0,
    "totalQuestions": 2,
    "cefrEstimate": null,
    "createdAt": "…",
    "completedAt": null
  },
  "test": { "id": "…", "title": "…", "questionCount": 2, "questions": [ … ] },
  "answers": [],
  "review": null,
  "resumed": false,
  "cefrEstimateIsAdvisory": true
}
```

`test.questions` contains only the public question shape: no correct option,
transcript, translation, explanation, distractor notes, or vocabulary.

### `GET /api/attempts/[attemptId]`

Resume/review endpoint.

- `review` is `null` while the attempt is `in_progress`.
- After completion, `review` is the ordered list of per-question reveals.
- Another user's attempt is reported as `404 attempt_not_found` (existence is
  not disclosed).

### `POST /api/attempts/[attemptId]/answers`

Body: `{ "questionId": "listening-q1", "selectedOptionId": "b" }` (strict).

- Validates that the question belongs to the attempt's test **and** that the
  option belongs to the question.
- **First answer wins.** A repeat submission returns
  `alreadyAnswered: true` with the reveal for the *stored* selection; nothing is
  overwritten.
- Returns that question's reveal immediately (correct option, explanation,
  transcript, translation, key sentence, distractor notes, vocabulary).

### `POST /api/attempts/[attemptId]/complete`

- Scores server-side from the stored selections; the client never supplies a
  score.
- Requires **every** question to be answered, otherwise `409` with
  `details.questionIds` / `details.questionNumbers`.
- Stores `score`, `total_questions`, `completed_at`, and an advisory
  `cefr_estimate` (accuracy bands C2…A1). The band is a study indication, not an
  official TCF Canada level.
- Idempotent: completing an already-completed attempt returns the stored result.

## Error codes

| Status | `code` | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | Body failed schema validation |
| 400 | `invalid_option` | Option is not part of the question |
| 400 | `question_not_in_test` | Question is not in this attempt's test |
| 400 | `invalid_json` | Body was not JSON |
| 404 | `test_not_found` | Test is missing or not published |
| 404 | `attempt_not_found` | Attempt missing or owned by someone else |
| 409 | `attempt_completed` | Answer submitted after completion |
| 409 | `unanswered_questions` | Completion attempted too early |
| 409 | `attempt_content_unavailable` | Test/version no longer published |
| 413 | `payload_too_large` | Body exceeded 4 KB |
| 500 | `internal_error` | Unexpected failure (details only in server logs) |

## Persistence

`test_attempts` already stores `answers JSONB`. To make concurrent submissions
safe, Step 6 adds one additive migration:
`supabase/migrations/202612090001_record_attempt_answer.sql`.

- `record_attempt_answer(attempt_id, user_id, question_id, option_id)` is
  `SECURITY DEFINER`, locks the attempt row (`FOR UPDATE`), verifies ownership
  and content version, keeps the first answer, and returns a status string.
- Execute is granted **only** to `service_role`. No table, policy, or existing
  grant changes. `anon`/`authenticated` still cannot write attempts directly.

All attempt reads/writes go through the service-role client; ownership is
checked in application code (`user_id = auth user`) in addition to the RPC's
check.

## Known follow-ups

- Applying the migration to the hosted project is still required before the
  endpoints work against `supabase-live`; tests run against an in-memory store.
- Rate limiting (PRD §11.2) is not part of Step 6.
- Content-version bumps intentionally orphan in-progress attempts
  (`attempt_content_unavailable`); resume only matches the current published
  version.
