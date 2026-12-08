# Content authoring, validation, and import

The authored catalogue lives in `data/*.json` and is the **source of truth**.

| File | Contents |
| --- | --- |
| `data/listening.json` | Listening tests and questions (audio keys, transcript, answer key). |
| `data/reading.json` | Reading tests and questions (passage, answer key). |
| `data/writing.json` | Writing prompts per tâche (model answers). |
| `data/speaking.json` | Speaking prompts per tâche (timers, rubric notes). |

All four files must share the same `version`, `examFamily`, and (by convention)
`sourceLicense`. Bump `version` whenever content changes — the importer refuses
to rewrite a published version with different content.

## Two schema layers

- `src/lib/content/authoring.ts` — full authoring shape, **including hidden
  answer material** (correct options, transcripts, explanations, model answers).
  Server-only.
- `src/lib/content/public.ts` — public DTOs plus explicit projections
  (`toPublicQuestion`, `toPublicTest`, `toPublicWritingPrompt`, …). These are the
  only shapes allowed to cross to the browser. They never spread the authoring
  object, so a new hidden field cannot leak by accident.
- `src/lib/content/schemas.ts` — stable entrypoint re-exporting both layers.

Never import `authoring.ts` from a client component.

## Validate

```bash
npm run validate:content
npm run validate:content -- --json
```

Exit code `0` means no errors; warnings do not fail the command.

Rules enforced:

**Errors**

- duplicate test IDs, duplicate test numbers per module, duplicate question IDs,
  duplicate question numbers within a test
- duplicate `previewRank` per `(module, cefrLevel)`
- `correctOptionId` not present in `options`, duplicate option IDs
- distractor explanation targeting an unknown option or the correct option
- Reading question without `passageText`
- `isDuplicate` without a resolvable, same-module, same-CEFR canonical question
- writing `minWords >= maxWords`
- mismatched `version` / `examFamily`
- unsafe IDs (lowercase slug required)

**Warnings**

- listening question without `audioObjectKey` (`MISSING_AUDIO`)
- listening question without a French transcript
- duplicate vocabulary terms inside one question/prompt
- non-contiguous question numbers in a test

`MISSING_AUDIO` is a warning while the starter catalogue has no audio assets.
Promote it to an error once audio files exist.

## Import

```bash
npm run import:content -- --dry-run   # validate + plan only, writes nothing
npm run import:content                # plan only, writes nothing
npm run import:content -- --apply     # upsert as DRAFT
npm run import:content -- --publish   # upsert as PUBLISHED (implies --apply)
```

Writes require an explicit flag: without `--apply` or `--publish` the command
stops after printing the plan.

The loader only serves content whose `content_versions.status = 'published'`.
A draft import is therefore invisible to the app until published.

Check what the database and the dashboard loader actually see (read-only):

```bash
npm run content:status
```

Import order (handled automatically):

1. `content_versions`
2. `tests`
3. `questions` — canonical rows first, duplicates last (non-deferrable self-FK)
4. `writing_prompts`, `speaking_prompts`

Safety properties:

- validation runs before any database call;
- a published version with a different checksum is never overwritten;
- archived versions are never re-imported;
- the import plan contains answer keys and is **never logged**;
- no credentials or connection strings are printed.

The importer only upserts; it never deletes rows removed from `data/*.json`.
Prune manually in a controlled migration if that is ever required.
