# Progress & Attempts History UI (Phase 2, Step 7) — Design Review

Status: **proposal, no code yet**. Needs explicit approval before implementation.

## 0. Where we are

- Steps 1–5 are committed locally (`89e9a25`, `d0d23e7`, `0954e1d`). Nothing is pushed.
- The attempt lifecycle (Step 6) is live: `POST /api/attempts`,
  `GET /api/attempts/[attemptId]`, `POST /api/attempts/[attemptId]/answers`,
  `POST /api/attempts/[attemptId]/complete`. `test_attempts` rows exist for
  Listening/Reading only.
- The dashboard already loads `getDashboardOverviewData()` in two places
  (`(app)/dashboard/layout.tsx` and `(app)/dashboard/page.tsx`) and renders
  four stat tiles plus five module cards.
- Completed attempts already render a full review. `ListeningRunner` /
  `ReadingRunner` accept `?attempt=<id>` and fall into `CompletionSummary`,
  which shows score, CEFR estimate, and the per-question reveal
  (transcript, translation, explanation, vocabulary).

Step 7 therefore adds **visibility** over data that already exists. It does not
add answer material, new content tables, or guest access.

## 1. Scope

In scope:

1. Dashboard **Recent practice** list (last 5 attempts, resumable or reviewable).
2. Per-module **progress cards** (Listening, Reading, Writing).
3. **Attempts history** page with pagination.
4. **Attempt detail** entry point — reuse the runner review, no duplicate
   reveal UI.
5. **CEFR derivation** display rules (stored estimate + advisory labeling).
6. A server-only **progress loader** that aggregates attempts for one user.

Out of scope (explicitly):

- Guest preview / local fallback scoring (Phase 3).
- Writing/Speaking attempt persistence — there is no attempt row to show.
- Charts, streaks, time-on-task, or any timer analytics (not stored).
- Any change to `getDashboardOverviewData()`'s existing fields or to RLS.
- Any new client-side fetch endpoint for history.

## 2. Facts and constraints

### 2.1 What `test_attempts` actually contains

```
id UUID, user_id UUID, module exam_module, test_id TEXT, content_version TEXT,
status in_progress|completed, score INT, total_questions INT,
cefr_estimate cefr_level NULL, answers JSONB, completed_at TIMESTAMPTZ NULL,
created_at, updated_at
```

- `test_id` has **no foreign key** to `public.tests`, so PostgREST embedding
  (`tests(title)`) is not available. Titles must be resolved with a second
  query (`tests` ids are globally unique).
- `answers` JSONB holds `{ questionId: { selectedOptionId, answeredAt } }`.
  It is sufficient to recompute accuracy but must **never** be serialized into
  a page payload — history DTOs carry aggregates only.
- `status = in_progress` rows are legitimate and resumable.

### 2.2 The review payload is already properly gated

`service.buildView()` sets `review: null` unless `status === "completed"`.
`CompletionSummary` renders only from that `review`. Step 7 must not move any
of that data into history lists or the progress loader.

### 2.3 Content may be retired after an attempt

`requireTest()` throws `409 attempt_content_unavailable` when the attempt's
`content_version` is no longer published. History must survive this: the row
still shows score/CEFR/date, but the link is rendered as
**Review unavailable — test content updated** instead of a broken runner entry.

### 2.4 Titles can still be resolved for retired versions

`tests.id` is a primary key across versions, and the loader reads with the
service-role client (bypasses the content RLS). So `.in("id", ids)` returns the
title even when that version is unpublished. Only a genuinely deleted test
row loses its title; the fallback is `"<Module> practice test"`.

### 2.5 Writing has no attempt rows

`test_attempts.module` cannot be `writing` because no endpoint creates one.
The Writing progress card is therefore **bookmark-based** (`bookmarks.item_type
= "writing_prompt"`), and that must be stated in the UI copy: "X of Y prompts
saved", not "X completed".

### 2.6 Local fallback mode has no user

`shouldUseLocalDataFallback()` (no Supabase env) renders the dashboard with a
synthetic email and zero counts. The progress loader must return an empty
result there and the UI must show a sign-in/practice empty state, not zeros
pretending to be data.

### 2.7 `getDashboardOverviewData()` is called twice per dashboard request

`layout.tsx` and `page.tsx` both call it. Adding attempt aggregation to it
would double those queries on every dashboard load. This drives decision D1.

## 3. Decision D1 — new server-only progress loader, not an overload

**Chosen:** a new `src/lib/progress/` module with two server-only entry points:

```ts
getProgressSummary(userId: string | null): Promise<ProgressSummary>
getAttemptHistory(userId: string | null, page: number): Promise<AttemptHistoryPage>
```

`getDashboardOverviewData()` is left unchanged. Reasons:

- It already runs twice per dashboard request; attempts must not be added to
  both copies.
- Its return type (`DashboardOverviewData`) is a public catalog summary; mixing
  per-user attempt rows into it widens the shape used by the layout.
- History pagination has nothing to do with overview counts.
- Keeping it untouched means zero regression risk to Step 1–5 pages and tests.

The page composes: `overview = getDashboardOverviewData(...)` for the catalog
tiles (unchanged) and `progress = getProgressSummary(user?.id)` for the new
sections. The layout keeps calling `getDashboardOverviewData()` only for shell
chrome.

`getProgressSummary` returns `null`-user safe empty data:

```ts
interface ProgressSummary {
  dataSource: "supabase" | "unavailable";
  modules: {
    listening: ModuleProgress;
    reading: ModuleProgress;
    writing: WritingProgress;
  };
  recentAttempts: RecentAttempt[];
  totals: {
    completedAttempts: number;   // listening + reading completed rows
    reviewableAttempts: number;  // completed AND content still published
    bookmarks: number;           // writing_prompt bookmarks
  };
}

interface ModuleProgress {
  module: "listening" | "reading";
  completedAttempts: number;
  averageAccuracy: number | null;   // 0..1, one decimal-free ratio
  bestAccuracy: number | null;      // 0..1
  bestCefr: CefrLevel | null;       // highest stored band, advisory
  latestCefr: CefrLevel | null;
  latestCompletedAt: string | null;
}

interface RecentAttempt {
  id: string;
  module: "listening" | "reading";
  testId: string;
  testTitle: string;
  status: "in_progress" | "completed";
  score: number;
  totalQuestions: number;
  accuracy: number | null;      // null while in_progress
  cefrEstimate: CefrLevel | null;
  completedAt: string | null;
  updatedAt: string;
  reviewable: boolean;          // completed && content version published
}
```

## 4. Data access

### 4.1 Store port extension

`AttemptStore` gains one read method:

```ts
listAttempts(
  userId: string,
  options: { limit: number; offset: number },
): Promise<{ attempts: AttemptRecord[]; total: number }>;
```

- Supabase adapter: `.eq("user_id", userId)`, `.order("updated_at", { ascending: false })`,
  `.order("id")` as a stable tiebreak, `.range(offset, offset + limit - 1)`,
  `{ count: "exact" }`. No status filter — in-progress rows are shown and
  resumable.
- The in-memory test double implements the same ordering/pagination so unit
  tests exercise identical semantics.
- The service layer is untouched; listing is a read-only store call used by the
  loader, not by the attempt lifecycle.

### 4.2 Loader queries (server-only, admin client)

1. `test_attempts` page/summary rows via the store (user-filtered).
2. `tests` by id set for titles.
3. `content_versions` published keys to compute `reviewable`.
4. `bookmarks` count (`item_type = "writing_prompt"`) for the Writing card.

For the summary aggregates, fetch completed attempts with a bounded window
(`limit 100`, `updated_at desc`) and aggregate in a pure function. Per-user
attempt volume is tiny; this avoids a Postgres aggregate RPC and keeps the
logic unit-testable. The history page uses the paginated store call and does
not re-aggregate.

Aggregation lives in `src/lib/progress/aggregate.ts` — pure, no I/O:

```ts
aggregateModuleProgress(
  module: "listening" | "reading",
  attempts: AttemptRecord[],
): ModuleProgress;
toRecentAttempt(record: AttemptRecord, titleById: Map<string, TestTitle>): RecentAttempt;
```

### 4.3 Accuracy and CEFR

- `accuracy = score / total_questions`, clamped to `[0, 1]`. Display as
  `Math.round(accuracy * 100)%`.
- Aggregate accuracy ignores `in_progress` rows and rows with
  `total_questions <= 0`.
- **CEFR is read from `cefr_estimate`**, not recomputed on the dashboard.
  Stored value is the completion-time truth; recomputing would silently drift
  if `CEFR_ACCURACY_BANDS` ever changes.
- If a legacy completed row has `cefr_estimate = null`, fall back to
  `estimateCefr(score, totalQuestions)` (reused from `lib/attempts/scoring.ts`).
- `bestCefr` uses a fixed rank `C2 > C1 > B2 > B1 > A2 > A1` over non-null
  stored values.
- Every CEFR surface keeps the advisory wording already used in
  `CompletionSummary`: "Advisory — not an official TCF Canada level." No card,
  badge, or tooltip may present it as a certified level.

## 5. Information architecture

- Nav: add `Progress` (`/dashboard/progress`, `TrendingUp`) between `Writing`
  and `Unique Qs` in `DashboardShell` desktop + mobile nav.
- Dashboard page: new sections inserted after the stat strip:
  1. **Your progress** — three module cards (Listening, Reading, Writing).
  2. **Recent practice** — up to 5 rows, with "View all" → `/dashboard/progress`.
- `/dashboard/progress`: module summary cards (same component), full attempt
  table/list with pagination, CEFR advisory footnote.
- Attempt detail: link to `/dashboard/{module}/{testId}?attempt={id}`. No new
  detail route is introduced; `CompletionSummary` is already the review screen
  and already handles `completed`. In-progress rows link to the same URL and
  resume the attempt.

## 6. Screen-by-screen spec

### 6.1 Dashboard — "Your progress"

Three cards, same visual language as `ModuleCard` but non-clickable body with a
link in the footer.

**Listening / Reading card**

- Header: module name + icon.
- Primary metric: `{completedAttempts} completed` (or "No practice yet").
- Secondary: `Average {n}%` and `Best {m}%` when at least one completed
  attempt exists; otherwise "—".
- CEFR badge: `Latest: B2` with visible `Advisory` suffix; `Best: B2` on the
  progress page only (keep the dashboard card to one badge).
- Footer link: `Practice Listening →` / `Review history →`.

**Writing card**

- Primary metric: `{bookmarks} saved` out of `{counts.writingPrompts}` prompts.
- Copy: "Writing is a library — save prompts to build your task bank."
- No accuracy, no CEFR (there are no writing attempts).
- Footer: `Browse prompts →`.

### 6.2 Dashboard — "Recent practice"

- Title row: `Recent practice` + `View all`.
- Empty state (signed in, no rows): "No attempts yet. Start with a Listening
  or Reading test." plus the existing module cards remain the primary CTA.
- Row content: module badge, test title, `score/total` + `%`, CEFR badge
  (completed only), relative/absolute date (`<time dateTime>`), status chip
  (`In progress` or `Completed`).
- Action: `Continue` for in-progress, `Review` for completed+reviewable,
  `Review unavailable` (disabled text, no link) for completed+retired content.
- Row link target: `/dashboard/{module}/{testId}?attempt={id}`.
- The list must not contain per-question data, selected options, or answer text.

### 6.3 `/dashboard/progress`

- Heading + one-line explanation: "Every attempt you have started, newest
  first. Scores are stored at completion."
- Module summary cards (same component, with both Latest and Best badges).
- Attempt list: same row component as Recent practice, 10 per page, newest
  `updated_at` first.
- Pagination: server component reading `?page=`; clamp `page >= 1`; render
  `Previous` / `Next` plus `Page X of Y`. If `page` exceeds the last page,
  show the last page and a hint. No client-side fetching.
- Empty state mirrors the dashboard empty state.
- Advisory footnote at the bottom of the CEFR area, not per row (rows carry a
  compact badge with `title`/visible "advisory" marker).

### 6.4 Attempt detail (reused review)

No new component. Confirm the existing flow:

- `?attempt=<id>` on a completed, still-published test renders
  `CompletionSummary` with score, CEFR, and the full reveal.
- Retake button creates a fresh attempt and navigates with the new id.
- For retired content the runner surfaces `attempt_content_unavailable`; the
  history link is suppressed so users do not hit a dead end.

### 6.5 Error and loading states

- Loader failures (admin client missing, query error) degrade to
  `dataSource: "unavailable"` with empty arrays and a muted inline note
  ("Progress is temporarily unavailable.") — the dashboard must still render.
- No skeleton components; these are `force-dynamic` server pages.
- Dates use `Intl.DateTimeFormat` on the server (locale `en-CA`, fixed format)
  to avoid hydration mismatch.

## 7. Leak and security checks

1. **History DTOs** (`ProgressSummary`, `RecentAttempt`, `ModuleProgress`) are
   built by whitelisting fields. Add a unit test that
   `JSON.stringify(summary)` contains none of: `correctOptionId`,
   `selectedOptionId`, `explanationEn`, `transcriptFr`, `translationEn`,
   `keySentence`, `distractorExplanations`, `vocabulary`, `modelAnswer`.
2. **No new API route**, so no new origin/CSRF surface. History is rendered
   server-side under the existing `/dashboard` auth redirect.
3. **Ownership**: every store query is `.eq("user_id", userId)`; the loader
   never accepts a `userId` from the URL.
4. **RLS untouched**: no migration, no policy change. Service-role reads stay
   server-only (`import "server-only"` in `src/lib/progress/loader.ts`).
5. **Retired content** never re-enables answer access: the runner still
   enforces published-version matching.
6. **Writing card** only reads bookmark count; the model answer is never
   touched.

## 8. Accessibility

- Recent/history rows are a `<ul>` of `<li>`; each row has one primary link
  with an accessible name that includes module, test title, and status
  (e.g. "Reading practice test 2, completed, 80 percent, B2 advisory").
- Status is text, never color-only. Accuracy has a `%` text value.
- CEFR badges: visible "advisory" word or an `aria-describedby` pointing at the
  footnote; no bare `title` tooltip as the only explanation.
- Pagination uses real links (`<Link href>`), not buttons with JS, so it works
  with keyboard and middle-click; disabled edges render as `<span aria-disabled>`.
- `<time dateTime={iso}>` for dates. Focus ring styles come from the existing
  link patterns.
- Mobile 390px: rows stack (title on one line, meta wraps); no horizontal
  scroll; verified with the existing Playwright pass style.

## 9. Testing strategy

New unit tests (pure, no DB):

- `tests/unit/progress-aggregate.test.ts`
  - ignores in-progress rows for accuracy/CEFR aggregates;
  - average/best accuracy math incl. rounding boundaries;
  - `bestCefr` ranking C2 > C1 > B2 > B1 > A2 > A1;
  - null `cefr_estimate` falls back to `estimateCefr`;
  - zero completed attempts → `null` metrics, not `0`;
  - `reviewable` false when content version is unpublished;
  - title fallback when the test row is missing.
- `tests/unit/progress-dto-leak.test.ts`
  - whitelist/leak assertions from §7.1.
- `tests/unit/attempts-store-list.test.ts`
  - in-memory store returns newest-first, honors limit/offset, counts total,
  filters by user.

Existing suites must stay green: `attempts-service`, `attempts-routes`,
`attempts-scoring`, `attempts-schemas`, `ui-model`, `loader-fallback`.

Manual verification (after implementation):

- Typecheck / test / build clean.
- Signed-in E2E: complete a Listening test → dashboard shows the attempt with
  score, CEFR, and working `Review`; history page lists it; detail review shows
  the reveal; retired-version simulation shows "Review unavailable".
- In-progress attempt appears with `Continue` and resumes at the saved answer.
- Writing card counts bookmarks and changes after saving/unsaving a prompt.
- Network/HTML checks: no answer keys in dashboard/history HTML or RSC payload.
- Keyboard-only pass and 390x844 no-horizontal-scroll pass.

## 10. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| D1 | Extend `getDashboardOverviewData` vs new loader | New `src/lib/progress` loader (§3) |
| D2 | New API route for history vs server rendering | Server rendering + `?page=` (§6.3) |
| D3 | Attempt detail: new route vs reuse `?attempt=` | Reuse runner review (§6.4) |
| D4 | Include in-progress attempts in history | Yes, with `Continue` (§4.1) |
| D5 | Recompute CEFR vs read stored | Read stored; fallback recompute only when null (§4.3) |
| D6 | Writing progress representation | Bookmarks vs published prompts, no CEFR (§6.1) |
| D7 | Add `Progress` nav item | Yes (§5) |

## 11. Acceptance criteria

1. Dashboard shows three progress cards and up to five recent attempts without
   changing any existing tile or module card behavior.
2. `/dashboard/progress` lists all of the user's attempts, newest first, with
   working pagination and an empty state.
3. Completed attempts open the existing review (`?attempt=`), including score,
   CEFR advisory, and per-question reveal; in-progress attempts resume.
4. Retired-content attempts remain listed with stored score/date and a disabled
   `Review unavailable` state.
5. CEFR is always labeled advisory; no surface implies an official TCF level.
6. History/overview payloads contain no answer keys, transcripts,
   explanations, vocabulary, or selected options.
7. Writing card reflects bookmark count only and never claims completed
   writing attempts.
8. Local fallback mode renders an explanatory empty state and does not query
   Supabase.
9. `npm run typecheck`, `npm test`, `npm run build` pass; new tests cover
   aggregation, pagination, and DTO leaks.
10. No migration, no RLS change, no new secret, `.env.local` untouched.

## 12. Build order (after approval)

1. `AttemptStore.listAttempts` + Supabase adapter + in-memory double (+ test).
2. `src/lib/progress/aggregate.ts` + types (+ tests).
3. `src/lib/progress/loader.ts` (`import "server-only"`, admin client, title map,
   `reviewable`, bookmark count; graceful degradation).
4. `ModuleProgressCard` + `AttemptRow` shared components.
5. Dashboard page sections (progress + recent).
6. `/dashboard/progress` page with `?page=` pagination.
7. Nav entry in `DashboardShell`.
8. Manual E2E, leak checks, keyboard/mobile pass, typecheck/test/build.
9. Report back; commit only after explicit instruction.
