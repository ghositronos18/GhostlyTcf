# Step 3 — Listening Practice UI (design review)

Status: **approved** (decisions D1–D5 locked). Implementation follows the build
order in §12. No changes to grants, RLS, or migrations.

## 0. Where we are

| Piece | State |
| --- | --- |
| `/dashboard/listening` | Placeholder card (`ModulePlaceholder`, "Phase 2") |
| Attempt API (Step 6) | Live: `POST /api/attempts`, `GET /api/attempts/[id]`, `…/answers`, `…/complete` |
| Public DTO | `AttemptView { attempt, test, answers, review, resumed, cefrEstimateIsAdvisory }` |
| Reveal DTO | `AnswerReveal` (correct option, explanation, transcript, translation, key sentence, distractors, vocabulary) |
| Styling | Tailwind v4 + CSS tokens in `globals.css`; no component library (plain Tailwind + `lucide-react`) |
| Published content | 1 Listening test / 2 questions (`q-list-01-01`, `q-list-01-02`) |
| Audio | `audioObjectKey` is `null` on both questions (see D1) |

## 1. PRD §5.1 requirements → feasibility

| PRD requirement | Data/API source | Status |
| --- | --- | --- |
| Audio player | `test.questions[].audioObjectKey` | Blocked until audio assets exist (D1) |
| Play / pause | audio element | Blocked (no source) |
| Speed 0.75× / 1× / 1.25× | `audio.playbackRate` | Blocked (no source) |
| Progress indicator | `answers.length / totalQuestions` | Ready |
| Multiple-choice questions | `test.questions[].options` | Ready |
| Question navigation | `test.questions` + `answers` | Ready |
| Answer selection + submit | `POST …/answers` | Ready |
| Correct/incorrect after submit | `answer.isCorrect` | Ready |
| French transcript | `answer.transcriptFr` | Ready |
| English translation | `answer.translationEn` | Ready |
| Key sentence highlight | `answer.keySentence` | Ready |
| Plain-English explanation | `answer.explanationEn` | Ready |
| Distractor explanations | `answer.distractorExplanations` | Ready (conditional) |
| Key vocabulary | `answer.vocabulary` | Ready (conditional) |
| Review of previous answers | `review` | Partial — see D3 |

## 2. Blocking gaps

### 2.1 No audio, and no way to serve it
Both published Listening questions have `"audioObjectKey": null`; the importer
reports `MISSING_AUDIO`. No bucket helper / signed-URL route exists.
`audioObjectKey` is a storage key, not a URL. Resolution: **D1**.

### 2.2 "Review previous answers" after reload (D3)
`buildView()` returns `review: null` while `status === "in_progress"`, which is
correct for leak safety. On refresh, answered questions return their selection
in `answers` but no reveal. Accept v1 limitation: reveals are session-only
plus the post-completion `review`.

### 2.3 Guest trial not reachable today (D2)
Layout redirects unauthenticated users to `/signin`; attempt routes return 401;
no public answer-key-free content endpoint exists. Deferred to Step 3b.

### 2.4 No module-list loader
Need `getPublishedTestsForModule("listening")` — a published-only primitive.

### 2.5 No UI test harness (D4)
Vitest runs `tests/**/*.test.ts` only. Use pure `ui-model` unit tests + manual E2E;
no jsdom / Testing Library.

## 3. Information architecture

```
/dashboard/listening            → test list (server component, published-only)
/dashboard/listening/[testId]   → practice runner (server shell + client runner)
    ?attempt=<uuid>             → resume/return to a specific attempt
```

## 4. Screen-by-screen spec

### 4.1 Landing (`/dashboard/listening`)
Header + `contentVersion` mono label; test cards (title, `testNumber`,
`questionCount`, guest badge, Start/Continue); "How it works" strip; empty state.

### 4.2 Runner
- Desktop `lg`: two columns — audio → prompt → options; right rail navigator +
  progress + **Finish test** (disabled until all answered).
- Mobile: stacked; navigator becomes a sticky bottom bar ("Q n / N" + prev/next).
- Select option → **Check answer** (explicit submit) → `POST …/answers`.
- First answer wins; options lock after submit; reveal appears inline.

### 4.3 Reveal panel (per question, post-submit)
Correct/incorrect banner (icon + text), your choice vs correct choice,
`explanationEn`, distractor rows, `transcriptFr` with `keySentence` highlighted,
`translationEn`, vocabulary chips. Nullable fields omitted.

### 4.4 Completion summary
Score, advisory CEFR (`cefrEstimate`) with explicit "advisory — not an official
TCF Canada level" label, scrollable review reusing the reveal panel, actions:
Retake / Back to Listening / Dashboard.

### 4.5 Error/edge states
| Situation | UI |
| --- | --- |
| `401 unauthenticated` | redirect `/signin?next=…` |
| `409 unanswered_questions` | highlight `details.questionNumbers` |
| `409 attempt_completed` | refetch view, show summary |
| `409 attempt_content_unavailable` | "This test was updated — start a new attempt" |
| `404 attempt_not_found` | not-found → back to landing |
| network/offline | inline retry banner; block submit while offline |
| `5xx` | generic error, no internals |

## 5. Component & file plan

| File | Responsibility |
| --- | --- |
| `src/app/(app)/dashboard/listening/page.tsx` | server: load module tests, render list |
| `src/app/(app)/dashboard/listening/[testId]/page.tsx` | server shell → mounts runner |
| `src/components/listening/ListeningRunner.tsx` | client state machine, API calls |
| `src/components/listening/AudioPlayer.tsx` | play/pause, speed, progress, "no audio" state |
| `src/components/listening/QuestionCard.tsx` | prompt + options (locked/selected) |
| `src/components/listening/RevealPanel.tsx` | shared reveal UI |
| `src/components/listening/QuestionNavigator.tsx` | pills + progress |
| `src/components/listening/CompletionSummary.tsx` | score + advisory CEFR + review |
| `src/lib/attempts/ui-model.ts` | pure helpers: progress, next-unanswered, canComplete, status maps |
| `src/lib/content/loader.ts` | add `getPublishedTestsForModule` |
| `src/lib/attempts/client.ts` | typed fetch wrappers + error-code mapping |

## 6. State machine (client)

```
idle → starting(POST /api/attempts) → ready(view)
ready → submittingAnswer → ready(+reveal for that question)
ready(all answered) → completing(POST …/complete) → completed(view.review)
any → error(code) → recover/refetch
```

- `answers[]` is the source of truth for "answered".
- Reveals kept in a `Map<questionId, AnswerReveal>` merged from submit responses.
- `resumed: true` → "Resumed your attempt" banner.
- Never trust client-side score; render only server `attempt.score` / `review`.

## 7. Design-system adherence

- Surfaces `rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]`.
- Accent `text-sky-400` / `hover:border-sky-500/40`; correct `emerald`, wrong `rose`.
- Serif headings (`font-serif`), mono metadata (`font-mono text-xs`).
- Dark mode via existing `.dark` tokens; no hard-coded hex.

## 8. Accessibility

- Audio: labelled play/pause (`aria-pressed`), speed radio group, progressbar.
- Navigator: real buttons, `aria-current="true"`, roving focus.
- Reveal: `aria-live="polite"`, move focus to reveal heading after submit.
- Correct/incorrect: icon + text, never colour alone.
- Full keyboard operation; visible focus rings; respect `prefers-reduced-motion`.

## 9. Testing strategy (D4)

- Unit-test `ui-model.ts` in existing vitest.
- Manual E2E against the hosted project.
- No jsdom / Testing Library in Step 3.

## 10. Locked decisions

| # | Decision | Locked outcome |
| --- | --- | --- |
| **D1** | Audio | Ship AudioPlayer scaffolding with explicit "Audio coming soon for this test" when `audioObjectKey` is null; no fake playback. Content follow-up later for audio + bucket helper. |
| **D2** | Guest trial | Defer to Step 3b; signed-out users redirect to sign-in. |
| **D3** | Resume reveal | Accept v1 limitation: reveal in-session + after completion only; no API change. |
| **D4** | UI tests | Pure `ui-model` unit tests + manual E2E; no jsdom/RTL. |
| **D5** | Layout | Split at `lg`, stack below. |

## 11. Acceptance criteria

1. `/dashboard/listening` lists only published Listening tests with counts + guest badge.
2. Start creates/resumes an attempt and lands on the runner with `resumed` handled.
3. Options lock after submit; per-question reveal shows each field only when present.
4. Navigator + progress reflect `answers`; Finish gated on all-answered with `unanswered_questions` numbers.
5. Completion shows server score, advisory CEFR label, and full review.
6. No hidden field appears in any pre-submit payload or DOM.
7. Keyboard-only playable; reveals announced; offline blocks submit.
8. `npm run typecheck` clean; `npm test` green; new `ui-model` tests pass.
9. No changes to existing grants/RLS/migrations.

## 12. Build order

1. `getPublishedTestsForModule` + landing page.
2. `ui-model.ts` + unit tests.
3. Runner shell + start/resume wiring.
4. QuestionCard + submit flow.
5. RevealPanel.
6. Navigator/progress + Finish/complete.
7. CompletionSummary (score + advisory CEFR + review).
8. AudioPlayer scaffolding with "no audio" state.
9. Error/offline states + a11y pass.
10. Manual E2E on hosted project.

## 13. Implementation status

All ten build-order items are implemented and verified.

| # | Item | Status | Notes |
| - | ---- | ------ | ----- |
| 1 | Module listing loader + landing | Done | `getPublishedTestsForModule("listening")`, cards link to `/dashboard/listening/[testId]`. |
| 2 | `ui-model.ts` + unit tests | Done | Pure helpers, 8 tests; suite total 86 tests / 10 files. |
| 3 | Runner shell + start/resume | Done | `?attempt=` resume, URL synced to the live attempt after start/retake, resumed banner on reload. |
| 4 | QuestionCard + submit | Done | Explicit "Check answer"; options lock after first stored answer. |
| 5 | RevealPanel | Done | Correct/incorrect state, why, distractors, FR transcript with key sentence highlighted, EN translation, vocabulary. |
| 6 | Navigator/progress + Finish | Done | Finish gated on all-answered; local fallback + server `409 unanswered_questions` handling. |
| 7 | CompletionSummary | Done | Server score, advisory CEFR, completed timestamp + content version, full review, retake. |
| 8 | AudioPlayer scaffolding | Done (D1) | Explicit "Audio coming soon for this test" while `audioObjectKey` is null; real player path ready for later content. |
| 9 | Error/offline + a11y | Done | Offline/error/fatal states; ARIA radiogroup with roving tabindex, arrow/Home/End selection; focus moves to question heading after navigation and to the completion heading after finishing; reveals are `aria-live="polite"`. |
| 10 | Manual E2E | Done | Signed-in run on the hosted project: landing -> start -> answer/reveal (correct + incorrect) -> finish -> full review -> retake -> refresh/resume. Keyboard-only path exercised (arrow select, Tab to Check answer, Enter). |

Deferred by decision: guest trial (D2), post-reload per-question reveal (D3), jsdom component tests (D4). Audio assets/bucket helper remain a content follow-up, not a Step 3 blocker.

