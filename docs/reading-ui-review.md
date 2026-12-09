# Step 4 — Reading Practice UI (design review)

Status: **implemented and verified** (2026-12-09). Approved as written,
including D1–D5, and built in the §12 order. Manual signed-in E2E, leak checks,
keyboard pass, and the full local gate (`typecheck`, `test`, `build`) all pass.
No grants, RLS, or migration changes were made.

## 0. Where we are

| Piece | State |
| --- | --- |
| `/dashboard/reading` | Published-only landing with counts, guest badge, and runner links |
| Attempt API (Step 6) | Live and module-agnostic: start / get / answer / complete |
| Public DTO | `PublicQuestion` already carries `passageText`; hidden fields stripped |
| Reveal DTO | `AnswerReveal` — for Reading, `transcriptFr`/`translationEn`/`keySentence` are `null`; `explanationEn`, distractors, vocabulary apply |
| Loader | `getPublishedTestsForModule("reading")` already exists and is published-only |
| Published content | 1 Reading test / 2 questions (`q-read-01-01` B1, `q-read-01-02` B2), each with its own `passageText` |
| Styling | Tailwind v4 + CSS tokens; no component library |

Reading needs **no new API, no schema change, no migration**. The server side
was built module-agnostic in Step 6 (`service.ts` and `supabase-store.ts`
already read `passage_text` and select by module).

## 1. PRD §5.2 requirements → feasibility

| PRD requirement | Data/API source | Status |
| --- | --- | --- |
| Reading passage | `test.questions[].passageText` (public) | Ready |
| Multiple-choice questions | `test.questions[].options` | Ready |
| Responsive passage/question layout | split pane at `lg`, stacked below | Ready |
| Question navigation | `test.questions` + `answers` | Ready (reuse) |
| Answer selection and submission | `POST …/answers` | Ready (reuse) |
| Correct/incorrect status | `answer.isCorrect` | Ready (reuse) |
| English explanation | `answer.explanationEn` | Ready (reuse) |
| Vocabulary where available | `answer.vocabulary` | Ready post-submit only |
| Review of previous answers | `review` after completion | Same v1 limitation as Listening (D3 in Step 3) |
| Answer reveal + server-side key protection | `AnswerReveal` only after submit | Ready |

## 2. Facts and constraints that shape the design

### 2.1 `passageText` is public by design
`PublicQuestionSchema` includes `passageText`, and `HIDDEN_QUESTION_FIELDS`
does not list it. That is correct: the passage is the question stimulus, not
answer material. The runner can (and must) render it **before** submission,
including on first load and on resume.

### 2.2 Current content: one passage per question
`data/reading.json` gives each question its own passage. Real TCF sets often
share one passage across several questions, so the UI should not *assume* a
1:1 mapping. Proposal in §4.3: group **contiguous** questions with identical
`passageText` and render the passage once for the group. With the current
content every group has size 1, so behaviour is unchanged today.

### 2.3 No audio path
Reading questions have `audioObjectKey: null` and no transcript. `AudioPlayer`
is not rendered at all in the Reading runner (not even a "coming soon" card).
`RevealPanel` already omits null transcript/translation blocks, so no changes
needed there.

### 2.4 Resume reveal limitation carries over
`buildView()` returns `review: null` while in progress, so after a refresh an
answered Reading question shows the saved selection but no explanation until
the attempt is completed. Same accepted v1 limitation as Listening; no API
change proposed.

### 2.5 Split screen is a layout change, not a component change
The existing `QuestionCard` is intentionally prompt+options only. The passage
must live in its **own pane**, outside the card, so the card can be reused
untouched and the passage can scroll independently.

## 3. Information architecture

```
/dashboard/reading            → published Reading test list (server component)
/dashboard/reading/[testId]   → reading runner (server shell + client runner)
    ?attempt=<uuid>           → resume/return to a specific attempt
```

Mirrors Listening exactly; the only new route is `reading/[testId]`.

## 4. Screen-by-screen spec

### 4.1 Landing (`/dashboard/reading`)

Same structure as the Listening landing so the product feels consistent:

- Header: `READING PRACTICE · <contentVersion>`, serif headline, one-line
  description that mentions the passage-first layout and post-answer
  explanations.
- Source badge (`supabase` / `local_json_fallback`) — useful while content is
  still being loaded.
- Test cards: title, `Test n · N questions`, guest badge, "Start or resume".
  Icon: `BookOpenText` (already used in the dashboard nav).
- "How it works" strip: Read the passage → Answer & reveal → Finish, with the
  advisory-CEFR wording reused from Listening.
- Empty state: "No published tests yet."

### 4.2 Runner — desktop (`lg` and up)

Two panes, no third rail (a 320px rail plus a passage pane would squeeze the
question text too much):

```
┌───────────────────────────────────────────────────────────────┐
│ ← Reading   Test title · version · In progress                │
├───────────────────────────────┬───────────────────────────────┤
│ READING PASSAGE               │ Q1 of 2            [1][2]     │
│ (sticky, own scroll)          │ progress bar                  │
│                               │ ┌───────────────────────────┐ │
│ passage text, max ~65ch,      │ │ prompt + 4 options        │ │
│ relaxed leading               │ │ [ Check answer ]          │ │
│                               │ └───────────────────────────┘ │
│                               │ reveal panel (after submit)   │
│                               │ [Next question] [Finish]      │
└───────────────────────────────┴───────────────────────────────┘
```

- Grid: `lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]`, `gap-6`.
- Passage pane: own surface card, `lg:sticky lg:top-20`,
  `lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto`, internal padding. Sticky +
  internal scroll keeps the passage visible while a long question pane scrolls.
- Question pane: navigator strip (reused `QuestionNavigator`, which is already
  a flex-wrap pill group), then `QuestionCard`, then `RevealPanel`, then
  navigation actions.
- `Finish test` sits under the question pane (desktop) and is gated on
  all-answered, exactly like Listening.

### 4.3 Passage pane (`PassagePanel`, new)

- Heading "Reading passage" (mono, uppercase, small) + optional
  `Questions 1–2` range label when the group has more than one question.
- Body: `whitespace-pre-line` (passages may contain intentional line breaks),
  `text-[15px] leading-7`, `max-w-[65ch]` for readable measure. No font-size
  controls in v1 (D5).
- Paragraph count is unknown, so no forced paragraph splitting; preserve the
  source text.
- Grouping rule (D3): contiguous run of questions where `passageText` is
  identical and non-empty. Group key = first question id. Navigating inside a
  group leaves the passage pane unchanged (no scroll-jump to top).
- `passageText: null` fallback: a compact notice "This question has no
  passage" and the question renders full-width. Defensive only; sample content
  and schema validation prevent it in practice.

### 4.4 Runner — mobile / narrow

Stacked, passage first, question second:

1. Header + navigator strip (pills scroll/wrap; progress bar).
2. Passage card — always visible, no collapse in v1 (D4), with a
   `max-h-[45vh] overflow-y-auto` cap so the question is never pushed far
   below the fold.
3. Question card + reveal.
4. Sticky bottom bar (reuse Listening's pattern): prev/next arrows, `Q n / N`
   and answered count, plus `Finish test` when all answered. Add a small
   "Passage ↑" link that scrolls back to the passage when the user is deep in
   the question/reveal area.

### 4.5 Reveal and completion

Unchanged components:

- `RevealPanel`: correct/incorrect, your answer vs correct answer, why,
  distractor explanations, vocabulary chips. Transcript/translation blocks are
  absent because those fields are `null` for Reading.
- `CompletionSummary`: server score, advisory CEFR with the explicit "not an
  official TCF Canada level" label, full review, Retake, Back to Reading,
  Dashboard.

### 4.6 Error / edge states

Same table as Listening (`docs/listening-ui-review.md` §4.5), with two
Reading-specific rows:

| Situation | UI |
| --- | --- |
| `passageText` missing | "This question has no passage." + full-width question |
| long passage | pane scrolls internally; focusable region for keyboard scrolling |

Everything else (401 redirect, 409 unanswered, 409 completed, 404, offline,
5xx) is handled by the shared runner logic (§6) and needs no Reading-specific
copy beyond the back-link label.

## 5. Reuse plan

### 5.1 Reused as-is (no edits)
- `src/lib/attempts/client.ts` — typed fetch wrappers.
- `src/lib/attempts/ui-model.ts` — progress, navigator items, reveals, score.
- `src/lib/attempts/schemas.ts`, `service.ts`, `supabase-store.ts`.
- `src/lib/content/loader.ts` — `getPublishedTestsForModule("reading")`.
- `AudioPlayer` — Listening only, not imported by Reading.

### 5.2 Moved to a shared folder (D1)

| From | To |
| --- | --- |
| `src/components/listening/QuestionCard.tsx` | `src/components/practice/QuestionCard.tsx` |
| `src/components/listening/RevealPanel.tsx` | `src/components/practice/RevealPanel.tsx` |
| `src/components/listening/QuestionNavigator.tsx` | `src/components/practice/QuestionNavigator.tsx` |
| `src/components/listening/CompletionSummary.tsx` | `src/components/practice/CompletionSummary.tsx` |

`ListeningRunner.tsx` and `AudioPlayer.tsx` stay in `src/components/listening/`.
Import updates are mechanical: 4 imports in `ListeningRunner.tsx`,
1 internal `RevealPanel` import in `CompletionSummary.tsx`, nothing else.
No behaviour change; `git mv` preserves history.

Alternative if the move is unwanted: import the four components from
`@/components/listening/...` in the Reading runner. Works, but the folder name
becomes misleading and invites future drift. Recommendation: move.

### 5.3 New files

| File | Responsibility |
| --- | --- |
| `src/components/practice/usePracticeAttempt.ts` | start/resume/submit/complete/retake state machine, errors, `?attempt=` sync (D2) |
| `src/components/reading/ReadingRunner.tsx` | Reading layout + presentation wiring |
| `src/components/reading/PassagePanel.tsx` | passage pane, group label, null fallback |
| `src/lib/attempts/passage.ts` | `getPassageGroups(questions)` pure helper |
| `src/app/(app)/dashboard/reading/[testId]/page.tsx` | server shell, async params/searchParams |
| `tests/unit/passage.test.ts` | grouping unit tests |

## 6. Runner logic sharing (D2)

`ListeningRunner.tsx` currently owns ~250 lines of state machine. Copying it
into `ReadingRunner` would duplicate the most regression-prone code in the
step.

Proposal: extract a hook, `usePracticeAttempt({ testId, initialAttemptId })`,
returning:

```
view, reveals, currentQuestionId, selectedOptionId, lastRevealedId,
loading, fatalError, error, resumed, submitting, completing, retaking, offline,
selectOption, goToQuestion, move, submit, complete, retake, dismissError,
questionHeadingRef, completionHeadingRef
```

The hook keeps focus callbacks because they are bound to runner DOM refs, and
accepts no module-specific config except the fallback path for 401
(`usePathname()` is already generic). Runners keep all JSX. The Listening
runner is then reduced to markup + hook usage with byte-identical behaviour.

Cost: the diff touches shipped Listening code. Mitigation: this is the first
build-order item, verified with `npm run typecheck`, `npm test`, `npm run
build`, plus a manual Listening smoke run before Reading work starts.

## 7. Reading DTO leak checks

The Step 6 rules apply unchanged, but they must be verified against the
Reading payloads specifically, because Reading is the first module where the
passage is public while the key is not.

### 7.1 Network payloads (pre-submit)

`POST /api/attempts` and `GET /api/attempts/[id]` while `status ===
"in_progress"` must contain none of:

`correctOptionId`, `explanationEn`, `distractorExplanations`, `vocabulary`,
`transcriptFr`, `translationEn`, `keySentence`, and `review` must be `null`.

Must contain: `passageText` for each question, option `id` + `text` only,
`answers[]` without correctness, `attempt.score` (0 while in progress).

### 7.2 DOM

- Options render from `PublicQuestion.options`; no `data-correct`, no
  `aria-label` carrying the key, no hidden `<template>`/`<script>` with answer
  text.
- Pre-submit DOM contains no `explanationEn` / vocabulary text.
- The passage is rendered as visible text — expected, not a leak.

### 7.3 Server → client boundary

- `reading/[testId]/page.tsx` passes only `testId` and `attemptId` to the
  client runner. It must not load the test record server-side and pass full
  question objects into props (that would put store records into the RSC
  payload, including keys).
- The landing page passes only `PublicTestSummary` fields.

### 7.4 Reveal gating

- A per-question reveal is rendered only from the submit response or from
  `review` after completion — never from a client-side lookup.
- `CompletionSummary` only renders when `attempt.status === "completed"`.

### 7.5 Tests to add

- `attempts-service.test.ts`: a Reading fixture with `passageText` — start view
  includes `passageText`, `collectKeys(view)` excludes every
  `HIDDEN_QUESTION_FIELDS` entry, `review === null`; first submit returns
  `explanationEn` and `correctOptionId`; complete returns `review` of length N.
- `passage.test.ts`: single-question group, contiguous shared passage, two
  groups, null passage, non-adjacent identical text stays separate.
- Manual: Network tab + view-source check on the hosted project before
  completion.

## 8. Accessibility

- Passage pane is a labelled `region` (`aria-labelledby`) with
  `tabIndex={0}` so keyboard users can scroll it without a mouse.
- The passage is **not** `aria-live`; reveal and progress are.
- Navigator pills keep `aria-current` + answered/unanswered labels (reused).
- Focus moves to the question heading on navigation and to the completion
  heading after finishing (existing behaviour, preserved by the hook).
- Mobile "Passage ↑" is a real link/button with a visible label, not an
  icon-only control.
- Correct/incorrect is icon + text, never colour alone.
- Long-passage internal scroll must not create a focus trap; Tab continues to
  the question card.

## 9. Testing strategy

- Pure unit tests: `passage.ts`, plus the Reading cases in
  `attempts-service.test.ts`.
- `npm run typecheck`, `npm test`, `npm run build` after each build-order item.
- Manual signed-in E2E on the hosted project: landing → start → passage visible
  before answering → wrong answer → reveal → correct answer → reveal → finish →
  review → retake → refresh/resume.
- Keyboard-only pass: Tab to passage region, scroll, select option with arrows,
  Check answer, Tab through reveal, Finish.
- No jsdom / Testing Library (consistent with Step 3, D4).

## 10. Decisions needed

| # | Decision | Recommendation |
| --- | --- | --- |
| **D1** | Where shared primitives live | Move `QuestionCard`, `RevealPanel`, `QuestionNavigator`, `CompletionSummary` to `src/components/practice/`; update Listening imports; keep `AudioPlayer` in `listening/`. |
| **D2** | Share runner logic? | Extract `usePracticeAttempt` hook and refactor Listening to use it before building Reading. Alternative: duplicate ~250 lines into `ReadingRunner`. |
| **D3** | Shared passages | Contiguous-run grouping by identical `passageText`; one passage rendered per group. Current content is unaffected. Alternative: strict one-passage-per-question. |
| **D4** | Mobile passage | Always visible, capped height with internal scroll, plus a "Passage ↑" jump link. Alternative: `<details>` collapsed by default. |
| **D5** | Typography controls | None in v1 (no font-size / theme toggles); fixed readable measure. |

## 11. Acceptance criteria

1. `/dashboard/reading` lists only published Reading tests, with counts and
   guest badge, and links to the runner.
2. Starting or resuming lands on the runner with `?attempt=` synced and the
   resumed banner on reload.
3. Passage is visible before any answer is submitted; layout is split at `lg`
   and stacked below.
4. Options lock after the first stored answer; the reveal shows correctness,
   explanation, distractors, and vocabulary only when present.
5. Navigator/progress reflect `answers`; Finish is gated on all-answered and
   surfaces `409 unanswered_questions` numbers.
6. Completion shows server score, advisory CEFR label, and full review.
7. No hidden field appears in any pre-submit network payload, DOM, or RSC
   payload; `review` is `null` until completion.
8. Keyboard-only playable; passage region scrollable; reveals announced.
9. `npm run typecheck`, `npm test`, `npm run build` all pass.
10. No grants/RLS/migration changes; no changes to attempt endpoint contracts.

## 12. Build order

1. D1 move shared primitives + update Listening imports; verify build.
2. D2 extract `usePracticeAttempt`, refactor Listening, verify (typecheck,
   tests, build, manual Listening smoke).
3. `passage.ts` + unit tests.
4. Reading landing page.
5. `reading/[testId]` shell + `ReadingRunner` start/resume via the hook.
6. `PassagePanel` + split-screen/stacked layout.
7. Question card + submit + reveal wiring.
8. Navigator strip, Finish/complete, mobile bar.
9. Error/offline states + accessibility pass.
10. Leak checks (network/DOM/RSC) + manual E2E + update this doc's status.

## 13. Out of scope for this step

- Guest Reading trial (signed-out users redirect to `/signin`, as in Listening).
- Audio assets and bucket/signed-URL helpers.
- Reading font-size/theme controls.
- Per-question reveal after a page reload mid-attempt (existing limitation).
- Any API, schema, grant, RLS, or migration change.
- Question-grouping data model changes (grouping is presentation-only).

## 14. Implementation status (2026-12-09)

### 14.1 Built

| Build item | Result |
| --- | --- |
| 1. D1 shared primitives | `QuestionCard`, `RevealPanel`, `QuestionNavigator`, `CompletionSummary` moved to `src/components/practice/` (`git mv`); `AudioPlayer` stays in `listening/` |
| 2. D2 hook | `src/components/practice/usePracticeAttempt.ts`; `ListeningRunner.tsx` reduced to markup + hook, behaviour unchanged |
| 3. Grouping | `src/lib/attempts/passage.ts` + `tests/unit/passage.test.ts` |
| 4. Landing | `src/app/(app)/dashboard/reading/page.tsx` |
| 5. Shell | `src/app/(app)/dashboard/reading/[testId]/page.tsx` passes only `testId` + `attemptId` |
| 6. Layout | `src/components/reading/PassagePanel.tsx`, `ReadingRunner.tsx` — split at `lg`, stacked below, sticky/capped passage |
| 7–9. Wiring, mobile, a11y | Question card + submit/reveal, navigator + Finish, mobile bar with `Passage ↑`, focus management |

Extras that fell out of verification:

- `src/components/practice/RunnerHeader.tsx` and `ErrorBanner.tsx` extracted so
  both runners share the header and error surface.
- `CompletionSummary` gained `backHref` / `backLabel` props (defaults keep
  Listening on `/dashboard/listening`); the Reading completion view now passes
  the hook's `reveals` so the full review is populated after finishing.
- `QuestionCard` no longer renders `passageText`; the passage is owned by
  `PassagePanel`, so Reading does not show it twice and Listening is unchanged
  (its content has no `passageText`).

### 14.2 Fixed during E2E

The bootstrap effect in `usePracticeAttempt` originally paired
`bootstrappedRef` with a cancellation cleanup. React StrictMode's
mount → cleanup → mount cycle discarded the first request and skipped the
guarded second run, so both runners hung on "Preparing your test…" in dev.
The cleanup was removed; `bootstrappedRef` remains a one-shot guard, and a
comment records why.

### 14.3 Verification evidence

- `npm run typecheck`: clean.
- `npm test`: 98 passed, 11 files (includes `passage.test.ts` and the Reading
  cases in `attempts-service.test.ts`).
- `npm run build`: clean, including `/dashboard/reading` and
  `/dashboard/reading/[testId]`.
- Manual signed-in E2E (temp user, since deleted):
  start → passage visible pre-submit → wrong answer → reveal → next →
  correct answer → reveal → Finish → completion (server score + advisory CEFR +
  full review with why/distractors/vocabulary) → Retake → new `?attempt=` URL.
- Leak checks on the in-progress payloads (`POST /api/attempts`, RSC fetch):
  none of `correctOptionId`, `explanationEn`, `distractorExplanations`,
  `vocabulary`, `transcriptFr`, `translationEn`, `keySentence`, `isCorrect`;
  `review === null`; question keys are exactly
  `id, questionNumber, cefrLevel, promptText, options, passageText, audioObjectKey`
  and options expose `id, text` only.
- Layout: desktop `lg` renders passage and question side by side with the
  passage `position: sticky` and its own scroll; at 420×900 the DOM/visual
  order is navigator → capped passage → question, and `Passage ↑` is present.
- Keyboard: activating navigator pill 2 with Enter moves focus to the new
  question heading and swaps the passage to that group; ArrowDown in the
  radiogroup moves the selection (shared `QuestionCard` pattern).
