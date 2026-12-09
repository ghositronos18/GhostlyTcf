# Step 5 — Writing Prompt Library (design review)

Status: **proposed — awaiting approval**. No Step 5 code has been written.
This document is the review gate: implementation starts only after the
decisions in §10 are approved.

No grants, RLS, or migration changes are proposed. Everything below runs on the
schema that already exists.

## 0. Where we are

| Piece | State |
| --- | --- |
| `/dashboard/writing` | `ModulePlaceholder` stub — replaced by this step |
| Content | 3 published prompts in `data/writing.json`: `wr-t1-sample-01`, `wr-t2-sample-01`, `wr-t3-sample-01` |
| Authoring schema | `WritingPromptSchema` includes `modelAnswerFr`, `isGuestPreview` |
| Public DTO | `PublicWritingPromptSchema` + `toPublicWritingPrompt()` already strip `modelAnswerFr` (`HIDDEN_WRITING_FIELDS`) |
| Loader | `readLocalCatalogSummaries()` counts writing prompts; **no writing list/detail loader yet** |
| DB table | `public.writing_prompts` (`id`, `content_version`, `tache`, `category`, `title_fr`, `instructions_fr`, `instructions_en`, `min_words`, `max_words`, `guidance_en`, `useful_phrases_json`, `vocabulary_json`, `model_answer_fr`, `is_guest_preview`) |
| DB access | No anon/authenticated SELECT policy — reads must go through a server route/RSC using the service-role client |
| Bookmarks | Table, owner RLS (`select`/`insert`/`delete`), and grants to `authenticated` already exist; **no UI or API yet** |
| Practice primitives | `QuestionCard`, `RevealPanel`, `QuestionNavigator`, `CompletionSummary`, `ErrorBanner`, `RunnerHeader`, `usePracticeAttempt` in `src/components/practice/` |
| Auth | `/dashboard/*` is middleware-protected; guest trial is Step 7 |

Writing is a **prompt library**, not an attempt. It reuses no attempt API, no
scoring, and intentionally creates no `writing_attempts` rows (PRD §5.3 and
§10.3 keep submissions out of MVP scope).

## 1. PRD §5.3 requirements → feasibility

| Requirement | Source | Status |
| --- | --- | --- |
| Tâche 1 / 2 / 3 filter tabs | `writing_prompts.tache` | Ready |
| Prompt / instructions | `instructions_fr` (+ `instructions_en`) | Ready |
| Word-count requirements | `min_words` / `max_words` | Ready |
| Relevant task guidance | `guidance_en` | Ready |
| Useful expressions / key phrases | `useful_phrases_json` | Ready |
| Optional vocabulary | `vocabulary_json` | Ready |
| Collapsible model answer | `model_answer_fr` — **server-only, revealed on demand** | Needs endpoint (§6.2) |
| Save / bookmark action | `bookmarks` table + owner RLS | Needs endpoint (~§6.3) |
| Search and filtering | public prompt fields | Ready (client-side) |
| Guests view up to 3 prompts | `is_guest_preview` + `guest_sessions.writing_viewed_ids` | **Step 7**, not this step |
| Model answers labelled as learning examples | UI copy | This step |

## 2. Facts and constraints that shape the design

### 2.1 The model answer is the only hidden field
`HIDDEN_WRITING_FIELDS === ["modelAnswerFr"]`. Everything else in
`PublicWritingPrompt` is safe to render before reveal. The list and detail pages
therefore carry **no answer material**, and only the reveal endpoint returns
`modelAnswerFr`.

### 2.2 Content tables are not client-readable
`writing_prompts` has RLS enabled and zero public/authenticated SELECT policies
(migration `202612070002`). The browser cannot query it even with a session.
All reads go through a server component or route using
`createAdminSupabaseClient()` and a **published-version filter**
(`getPublishedVersionKeys`), exactly like Reading/Listening.

### 2.3 Bookmarks are already safe to write from the user context
The table has `unique (user_id, item_type, item_id)` and owner-only
select/insert/delete policies, with grants to `authenticated`. A route using the
**user-context** client can insert/delete directly; RLS enforces ownership, so
no service role is needed for writes. `item_type` is constrained to
`('writing_prompt','question')`.

### 2.4 The dashboard is signed-in only
`middleware.ts` and `(app)/dashboard/layout.tsx` redirect anonymous users to
`/signin`. The PRD guest allowance (3 prompts) belongs to the Step 7 guest-trial
flow, which already has `guest_sessions.writing_viewed_ids` reserved. Step 5
shows a `GUEST PREVIEW` badge on `isGuestPreview` prompts but does **not** open
an unauthenticated route. This mirrors how Listening/Reading badges work today.

### 2.5 Search must be accent-insensitive
Content is French (`déménagement`, `télétravail`). A naive `includes()` fails
for users typing without accents. Filtering is done in the browser over the
small published list using an NFD-normalised, lower-cased comparison.

### 2.6 The current library is small, so filtering is client-side
3 prompts today; the library is described as "free, forever" and grows only by
manual import. Filtering/searching a preloaded `PublicWritingPrompt[]` is
instant and avoids an extra round trip. The tâche is still reflected in the URL
(`?tache=`) so links are shareable.

## 3. Information architecture

```
/dashboard/writing               → library: tabs, search, saved filter, cards
    ?tache=1|2|3                 → preselected tâche tab
/dashboard/writing/[promptId]    → prompt detail + collapsible model answer
```

Two routes, both inside the authenticated dashboard shell. The detail route is
needed because the user asked for a "detail view" and because revealing the
model answer on demand is cleaner than shipping every answer into a list page.

## 4. Screen-by-screen spec

### 4.1 Library (`/dashboard/writing`)

Header (mirrors the Reading landing rhythm):

- `WRITING LIBRARY · <contentVersion>` (mono, sky).
- Serif headline: "Practise the three TCF writing tâches".
- One-line description: prompts, word limits, useful phrases, and a model
  answer you can reveal when you are ready.
- Source badge (`supabase` / `local_json_fallback`).

Controls:

- Tâche tabs: **Toutes / Tâche 1 / Tâche 2 / Tâche 3**, each with a count.
  Pill styling borrowed from `QuestionNavigator` (bordered, mono, active ring).
- Search field: labelled "Search prompts", placeholder
  `Title, topic, or instruction`. Clears with a visible button.
- Optional **Saved** toggle pill, shown only when the user has ≥1 bookmark,
  filtering to saved prompts.
- Result count in an `aria-live="polite"` region: `3 prompts` / `1 prompt`.

Cards (grid `md:grid-cols-2`):

| Element | Content |
| --- | --- |
| Tâche badge | `TÂCHE 1/2/3` |
| Category | mono, secondary text |
| Title | serif, `group-hover:text-sky` |
| Word range | `60–120 words` |
| Instructions | `line-clamp-2` of `instructionsFr` |
| Guest badge | `GUEST PREVIEW` when `isGuestPreview` |
| Bookmark button | top-right icon toggle, `aria-pressed`, accessible label |
| Action | "View prompt →" links to the detail route |

The card does **not** render guidance, phrases, vocabulary, or any answer text
— those belong to the detail view.

Empty states:

- No published prompts at all: "No published writing prompts yet."
- Filters match nothing: "No prompts match these filters." + "Clear filters".

### 4.2 Detail (`/dashboard/writing/[promptId]`)

Layout: single readable column (`max-w-3xl`), no side rail.

```
← Writing library                       [ Save prompt ]
TÂCHE 1 · Vie quotidienne / Logement        GUEST PREVIEW
Annoncer votre déménagement à un ami
60–120 words
──────────────────────────────────────────────────────
Instructions (FR)
  …full text…
English translation (when present)
  …optional…
Guidance
  …guidanceEn…
Useful phrases
  • Je viens tout juste d'emménager dans…
  • …
Vocabulary
  emménager — to move in
  lumineux / spacieux — bright / spacious
──────────────────────────────────────────────────────
[ Show model answer ]
```

- The prompt is fully visible before any reveal.
- `instructionsFr` is `whitespace-pre-line` (prompts may contain line breaks).
- Guidance, phrases, and vocabulary are grouped cards; empty arrays render
  nothing.
- Bookmark toggle in the header and/or beside the title, same component as the
  card.
- `notFound()` when the id is missing or not in a published version.

### 4.3 Model answer reveal

- Collapsed by default: a single button **"Show model answer"** with
  `aria-expanded` / `aria-controls`.
- On first open the client calls
  `GET /api/writing/prompts/[promptId]/model-answer`, shows a small
  "Loading model answer…" state, then caches the text in component state for
  the rest of the visit. Closing does not refetch; reopening is instant.
- Revealed block:
  - Heading "Model answer" + a `LEARNING EXAMPLE` pill.
  - Disclaimer directly under it:
    > This is a learning example written for practice — not an official TCF
    > Canada model answer or a guaranteed response.
  - French text in `whitespace-pre-line`, `max-w-[65ch]`, relaxed leading.
  - No copy/download/export controls in v1.
- Errors: inline alert inside the panel with a **Retry** button; 401 redirects
  to `/signin?next=…` through the same handling used by the attempt client.

### 4.4 Bookmark interaction

- Icon button (`Bookmark` / `BookmarkCheck` from `lucide-react`), text label
  next to it in the detail header, icon-only with tooltip/`aria-label` on cards.
- Optimistic toggle: flip immediately, call the API, revert on failure and show
  an inline alert.
- State is server-rendered on first load (`bookmarked` boolean per prompt), so
  there is no flash of wrong state.
- `aria-pressed={bookmarked}` plus label `Save prompt` / `Saved`.

### 4.5 Error / edge states

| Situation | UI |
| --- | --- |
| Not signed in (API) | 401 `unauthenticated` → redirect to `/signin` |
| Prompt not found / draft | `notFound()` (detail) or omitted (list) |
| Model answer lookup fails | Inline alert + Retry; prompt stays visible |
| Bookmark write fails | Revert optimistic state + inline alert |
| Offline | "You appear to be offline. Check your connection and retry." |
| Duplicate save (race) | Unique constraint + upsert → still `bookmarked: true` |
| Removing a missing bookmark | Treated as success (`bookmarked: false`) |

## 5. Reuse plan

### 5.1 Reused as-is
- `PublicWritingPromptSchema`, `toPublicWritingPrompt`, `HIDDEN_WRITING_FIELDS`
  (`src/lib/content/public.ts`).
- `WritingCatalogFileSchema` / `WritingPromptSchema` (authoring, server-side
  only).
- `jsonOk`, `jsonError`, `readJsonBody`, `parseWithSchema`, `isSameOrigin`
  (`src/lib/api/http.ts`).
- `requireApiUser`, `requireAdminClient` (`src/lib/api/guards.ts`).
- `getAuthenticatedUser`, `createServerSupabaseClient` (`src/lib/supabase/server.ts`).
- `getPublishedVersionKeys` (`src/lib/content/published.ts`).
- `ModulePlaceholder` styling is discarded with the stub; the dashboard shell,
  tokens, and fonts are unchanged.

### 5.2 Light refactor (recommended)

| File | Change | Why |
| --- | --- | --- |
| `src/components/practice/ErrorBanner.tsx` | Widen prop to `{ message: string; details?: string[]; onDismiss: () => void }` and update the one Listening call site | Lets Writing reuse the exact alert surface without importing attempt types. Type-only widening; no behaviour change. |

If the refactor is unwanted, Writing gets a local 10-line `InlineAlert` instead;
nothing else depends on this decision.

### 5.3 Styling reuse without code reuse
- Filter pills copy the `QuestionNavigator` pill classes (border, mono,
  `aria-current`/ring) but are a new `TacheTabs` component — the navigator is
  bound to attempt progress and would be the wrong abstraction here.
- The model-answer surface copies `RevealPanel`'s token usage
  (`rounded-2xl border bg-[var(--bg-surface)]`, mono uppercase labels) but is a
  new `ModelAnswerPanel`; `RevealPanel` props are attempt-specific
  (`AnswerReveal`, options, correctness) and must not be bent to fit.
- `CompletionSummary` and `usePracticeAttempt` are **not** used: there is no
  attempt, score, or completion in the library.

### 5.4 New files

| File | Responsibility |
| --- | --- |
| `src/lib/content/writing.ts` | Server-only published reads: list, detail, model answer |
| `src/lib/writing/search.ts` | `normalizeSearchText`, `filterPrompts`, word-range label |
| `src/lib/writing/schemas.ts` | API request/response schemas + types |
| `src/app/api/writing/prompts/[promptId]/model-answer/route.ts` | Reveal endpoint |
| `src/app/api/bookmarks/route.ts` | `POST` add / `DELETE` remove |
| `src/components/writing/WritingLibrary.tsx` | Client list: tabs, search, saved filter |
| `src/components/writing/PromptCard.tsx` | Card + bookmark toggle |
| `src/components/writing/BookmarkButton.tsx` | Shared optimistic toggle |
| `src/components/writing/ModelAnswerPanel.tsx` | Collapsible reveal + fetch |
| `src/app/(app)/dashboard/writing/page.tsx` | Server list page (replaces stub) |
| `src/app/(app)/dashboard/writing/[promptId]/page.tsx` | Server detail page |
| `tests/unit/writing-search.test.ts` | Filter/normalisation tests |
| `tests/unit/writing-routes.test.ts` | Endpoint tests |
| `tests/unit/writing-loader.test.ts` | Published-only + hidden-field tests |

## 6. Data and server design

### 6.1 Published reads (`src/lib/content/writing.ts`, server-only)

```
getPublishedWritingPrompts(): Promise<{
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  prompts: PublicWritingPrompt[];
}>

getPublishedWritingPromptById(id: string): Promise<{
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  prompt: PublicWritingPrompt | null;
}>

getPublishedWritingModelAnswer(id: string): Promise<{
  promptId: string;
  modelAnswerFr: string;
} | null>
```

- Supabase path: `getPublishedVersionKeys(admin)`, then
  `select(...).eq("id", id).in("content_version", versions)`.
- Column list is explicit and **never includes `model_answer_fr`** for list or
  detail. Only `getPublishedWritingModelAnswer` selects it.
- Map rows with `toPublicWritingPrompt()` so the projection stays the single
  source of truth for hidden fields.
- Local fallback: parse `data/writing.json` with
  `WritingCatalogFileSchema`, then `toPublicWritingPrompt` / direct
  `modelAnswerFr` for the reveal. Same published-only semantics (the fallback is
  used only when Supabase is unconfigured or empty).

### 6.2 Model-answer endpoint

```
GET /api/writing/prompts/[promptId]/model-answer

200 { promptId, modelAnswerFr, learningExample: true }
401 unauthenticated          (requireApiUser)
404 not_found                (missing / not published)
503 service_unavailable      (no admin client)
```

- `export const dynamic = "force-dynamic"`; responses use `jsonOk`, which sets
  `Cache-Control: no-store`.
- The route checks auth **before** any content lookup.
- The response contains only the answer text and the constant
  `learningExample: true`; no prompt row, no DB metadata.
- Client wrapper lives in `src/lib/writing/client.ts` and normalises failures
  into a `WritingClientError` (same shape as `AttemptClientError`), including
  `network_error` for offline.

### 6.3 Bookmark endpoint

```
POST   /api/bookmarks   { "itemType": "writing_prompt", "itemId": "wr-t1-sample-01" }
DELETE /api/bookmarks   { "itemType": "writing_prompt", "itemId": "wr-t1-sample-01" }

200 { itemId, bookmarked: true|false }
400 invalid_request / unsupported_item_type
401 unauthenticated
404 not_found                (itemType writing_prompt but prompt not published)
503 service_unavailable
```

- Body is validated with a Zod schema (`itemType` literal `"writing_prompt"`,
  `itemId` `min(1).max(120)`), then `isSameOrigin` for CSRF.
- `POST` verifies the prompt is published via `getPublishedWritingPromptById`
  (cheap, bounded) so arbitrary ids cannot be bookmarked.
- Uses the **user-context** Supabase client; inserts
  `{ user_id: user.id, item_type, item_id }`. `POST` uses `upsert` on the
  unique key so a double click stays idempotent; `DELETE` filters by
  `user_id` + `item_type` + `item_id`.
- The endpoint is generic (`item_type` is part of the body) so Listening/Reading
  can adopt it later without a breaking change.
- Server pages load initial bookmark state with the user-context client:
  `select("item_id").eq("item_type", "writing_prompt").eq("user_id", user.id)`.
  RLS already restricts this to the owner.

### 6.4 Page → client boundary

- `/dashboard/writing` passes only `PublicWritingPrompt[]`, `bookmarkedIds`, and
  `dataSource`/`contentVersion` to `WritingLibrary`. No raw rows, no
  `modelAnswerFr`.
- `/dashboard/writing/[promptId]` passes only `PublicWritingPrompt`,
  `bookmarked`, and `dataSource`/`contentVersion` to the detail view.
- Neither page imports or renders `model_answer_fr`; the reveal panel fetches it
  from the endpoint after the user expands.

## 7. Leak checks

### 7.1 List/detail payloads (before reveal)

`/dashboard/writing` and `/dashboard/writing/[promptId]` HTML/RSC must contain
none of the actual model-answer sentences. In particular search the rendered
output for a distinctive prefix such as `Salut Camille` and `Samedi dernier`,
and confirm `modelAnswerFr` / `model_answer_fr` never appears.

### 7.2 Network

- No request to `/api/writing/prompts/*/model-answer` on page load.
- Exactly one request when the panel is first expanded; closing/reopening does
  not refetch.
- List response (if any future API is added) contains only `PublicWritingPrompt`
  keys.

### 7.3 Reveal gating

- `ModelAnswerPanel` renders the answer only from the endpoint response stored
  in component state — never from props, `window`, `data-*`, or a lookup map.
- No answer text in `aria-label`, `<script>`, hidden `<template>`, or meta tags.

### 7.4 Tests to add

- `writing-loader.test.ts`: a Supabase row fixture includes
  `model_answer_fr`; `getPublishedWritingPrompts` and
  `getPublishedWritingPromptById` omit it, `collectKeys()` excludes
  `HIDDEN_WRITING_FIELDS`; a draft-only row is excluded; local fallback returns
  3 prompts with no answer field.
- `writing-routes.test.ts`: 401 without a user; 404 for a draft id; 200 returns
  `modelAnswerFr` for a published id; bookmark add is idempotent; remove is
  idempotent; cross-origin POST is rejected; unknown `itemType` is 400.
- `writing-search.test.ts`: accent-insensitive match (`deménagement` vs
  `demenagement`), tâche filter, saved-only filter, empty query, no-match.
- Manual: DevTools Network + view-source on the hosted project before expanding
  the model answer.

## 8. Accessibility

- Tâche tabs: group labelled "Filter by tâche"; buttons use `aria-pressed`
  (they filter one list, not switch tab panels). Arrow keys are not required for
  a toggle group; Tab reaches each pill in order.
- Search: visible `<label>`, `type="search"`, clear button with an accessible
  name; result count announced with `aria-live="polite"`.
- Bookmark: real `<button>` with `aria-pressed` and a text label (or
  `aria-label` on the icon-only card variant); state is not colour-only.
- Model answer: `button[aria-expanded][aria-controls]`, panel `role="region"`
  with `aria-labelledby`; `aria-busy` while loading; errors `role="alert"`.
- Cards: the whole card is not a link wrapping the bookmark button (nested
  interactive controls are invalid). Title is a link; the card surface uses
  `after:absolute` click expansion or a separate "View prompt" link.
- Focus stays on the reveal button after expanding; loading text is announced.
- Workshop copy and French text use `lang="fr"` on the prompt/answer blocks.

## 9. Testing strategy

- Pure unit tests for search/filter helpers and published-only reads.
- Route tests with mocked `getAuthenticatedUser` / admin client, following
  `tests/unit/attempts-routes.test.ts`.
- `npm run typecheck`, `npm test`, `npm run build` after each build-order item.
- Manual signed-in E2E:
  1. Load `/dashboard/writing`; see 3 prompts and counts.
  2. Switch Tâche tabs; URL gains `?tache=2`; only tâche 2 remains.
  3. Search with and without accents; clear search.
  4. Bookmark a prompt; reload; still saved; Saved filter shows it.
  5. Open detail; prompt visible; model answer absent from view-source.
  6. Expand model answer; endpoint fires once; "learning example" label shows.
  7. Collapse/reopen; no second request.
  8. Unbookmark; reload; state persists.
  9. Keyboard-only: tabs, search, card link, bookmark, reveal, back.
  10. Mobile 390×844: cards stack, detail readable, no horizontal scroll.
- No jsdom / Testing Library (consistent with Steps 3–4).

## 10. Decisions needed

| # | Decision | Recommendation |
| --- | --- | --- |
| **D1** | Where writing reads live | New server-only `src/lib/content/writing.ts` for list/detail/model answer; keep `loader.ts` for listening/reading. Alternative: grow `loader.ts`. |
| **D2** | Bookmark transport | `POST`/`DELETE /api/bookmarks` using the user-context Supabase client + RLS; server-render initial bookmark state. Alternative: browser Supabase client direct writes. |
| **D3** | Filter/search location | Client-side filtering of the preloaded public prompts; tâche mirrored in `?tache=`; accent-insensitive search. Alternative: server-side `ILIKE` per keystroke. |
| **D4** | Detail view | Dedicated `/dashboard/writing/[promptId]` route. Alternative: inline accordion on the list page. |
| **D5** | Model-answer reveal | Dedicated `GET` endpoint fetched on first expand, cached in state, `no-store`; never in list/detail RSC payload. Alternative: pass the answer into the detail RSC (rejected — it would leak in the payload). |
| **D6** | Guest preview | Out of scope for Step 5. Show the badge only; the 3-prompt guest allowance is implemented in Step 7 with `guest_sessions.writing_viewed_ids`. |

## 11. Acceptance criteria

1. `/dashboard/writing` replaces the stub and lists only published prompts, with
   correct tâche counts and a source badge.
2. Tâche tabs filter the list and persist in `?tache=`; search is
   accent-insensitive and clearable; result count is announced.
3. Bookmarks toggle optimistically, persist across reloads, and can be filtered;
   failures revert and alert.
4. Each card links to a detail page with prompt text, word range, guidance,
   useful phrases, and vocabulary (empty groups omitted).
5. The model answer is absent from list/detail HTML and from every pre-reveal
   payload; it loads only from the endpoint on first expand.
6. The revealed answer is labelled **LEARNING EXAMPLE** with the disclaimer, and
   reopening does not refetch.
7. Unknown/draft prompt ids return `notFound()`; API 401s route to sign-in.
8. No `modelAnswerFr` appears in any RSC prop, HTML, or list payload.
9. Keyboard-only and mobile passes succeed; no colour-only state.
10. `npm run typecheck`, `npm test`, and `npm run build` pass.

## 12. Build order (after approval)

1. `src/lib/content/writing.ts` + hidden-field/published-only tests.
2. `src/lib/writing/search.ts` + filter tests.
3. Bookmark route + tests.
4. Model-answer route + tests.
5. Library page, `WritingLibrary`, `PromptCard`, `BookmarkButton`.
6. Detail page + `ModelAnswerPanel`.
7. Accessibility, leak verification, full local gate, manual E2E.

No migration, no `supabase db push`, no grant/RLS change at any point.
