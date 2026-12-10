# Task B — Admin Question Bank Management & Publishing

**Project:** GhostlyTCF
**Status:** OWNER-APPROVED SCOPE — MERGED WITH CHATGPT REVIEW ROUND 2 — v1.2 LOCK CANDIDATE
**Review history:** v1.0 -> ChatGPT FIX BEFORE IMPLEMENTATION. v1.1 -> ChatGPT FIX BEFORE IMPLEMENTATION (5 MUST-FIX left). v1.2 merges all Round 2 fixes. No features added, no sections removed.
**Source of truth:** `GhostlyTCF-PRD-reviewed(1).md`, version 1.1
**Related document:** `Task-B-Admin-Publishing.md`
**Review history:** v1.0 reviewed by ChatGPT — verdict FIX BEFORE IMPLEMENTATION. All FIX / MISSING items merged below. No features added, no sections removed.

**Scope conflict rule (v1.2 FIX #7):**
An older document `Task-B-Admin-Publishing.md` said editing was out of scope because editing already existed. This newer owner-approved Task B PRD v1.2 OVERRIDES it. Where the two conflict, follow v1.2. The older statement must NOT be used to exclude editing from this task.

## 1. Objective

Complete the existing GhostlyTCF Admin content-management workflow.

The Admin must allow the authorized administrator to:

1. Add new examination content.
2. Edit existing question and prompt content.
3. Organize content by examination module and task.
4. Import and validate JSON content.
5. Preview content before publication.
6. Manage CEFR labels and duplicate/canonical-question information.
7. Publish and unpublish content safely.
8. Review the publication status of content.

This task is about managing the question bank. It is not a redesign of the public student application.

## 2. Scope and content organization

The initial examination is **TCF Canada**.

Organize content in this order:

1. Listening — Compréhension orale
2. Reading — Compréhension écrite
3. Writing — Expression écrite
   - Tâche 1
   - Tâche 2
   - Tâche 3
4. Speaking — Expression orale
   - Tâche 1
   - Tâche 2
   - Tâche 3

The content structure must support stable IDs for tests, questions and prompts, as required by the master PRD.

Content should be organized so that questions can belong to their appropriate tests or practice collections.

The architecture should remain extensible to other examination families in the future. Do not implement TEF, DELF or DALF content as part of this task.

## 3. Question and prompt management

### 3.1 Add content

The administrator must be able to create new content through the Admin interface.

Support the existing PRD content categories:

- Listening questions.
- Reading questions.
- Writing prompts.
- Speaking prompts.

The available fields must follow the existing content schemas and module requirements.

For example:

- Listening: question, answer options, correct answer, associated audio and relevant explanation content.
- Reading: passage, questions, answer options, correct answers and explanations.
- Writing: task, prompt instructions, word-count requirements, guidance, useful expressions and optional model answer.
- Speaking: task number, prompt and relevant task instructions.

Do not invent additional examination requirements or change the existing learning experience.

### 3.2 Edit content — MERGED FIX #1 (Published editing)

The administrator must be able to open an existing question or prompt, edit its supported fields and save the changes.

Requirements:

- Load the existing content before editing.
- Preserve stable IDs when editing an existing item.
- Validate changes before saving.
- Clearly indicate unsaved changes.
- Prevent accidental loss of edits.
- Keep the item's publication status visible.
- Do not silently publish an edited Draft.
- Do not silently publish an edited Published item without an explicit publication decision.

**Published-content editing rule — v1.2 CRITICAL FIX #1 (Historical integrity):**

Unpublishing alone is NEVER historical-version protection. Unpublish only changes visibility, it does not preserve content.

1. Inspect the repository FIRST to determine: (a) does it support immutable question revisions? (b) do student attempts store a full question snapshot, or only a stable question ID?
2. If versioning / snapshots exist: edits to a Published item create a new unpublished revision / Draft revision. The live student-visible version does NOT change until the admin explicitly confirms Republish. Old attempts keep their original version / snapshot.
3. If versioning / snapshots do NOT exist: editing a Published item that has EVER been used in a student attempt is BLOCKED until the owner approves a safe solution. The implementer must report this limitation and STOP — do not edit in place.
   - Exception: a Published item with ZERO attempts may be edited via Unpublish → Edit as Draft → Republish, because there is no history to damage.
4. In all cases: edits must never silently change content already used in student attempts. Historical attempts and scores must keep pointing to the exact version they used, or to an immutable snapshot.
5. Show a clear warning when opening a Published item for edit: "This item is Published. Edits will not affect the live version until you explicitly Republish" OR "This item has past attempts — editing is blocked until a safe versioning solution is approved" depending on which path applies.
6. Revision identity: an attempt must be able to distinguish which version of a question it used (revision ID / snapshot / version number). If the existing implementation cannot do this, report it as a blocker, do not invent a fake version number.

Inspect the current repository to determine how published content is versioned. Preserve existing student attempts and historical results when content is edited.

### 3.3 No deletion

Do not implement question deletion or mass deletion in this task.

Do not destroy historical attempts, scores or references to previously used questions.

## 4. JSON import and validation — MERGED FIX #2 + #3 (Import safety)

The administrator must be able to import content using the JSON workflow required by the master PRD.

Requirements:

- Validate imported content against the existing TypeScript/Zod content schemas.
- Identify invalid records and explain what needs correction.
- Detect duplicate or conflicting stable IDs.
- Avoid silently overwriting existing content.
- Show an import preview before saving.
- Clearly distinguish valid and invalid records.
- Do not publish imported content automatically.

**Import default rule (fixed, no override):**
- ALL newly imported content MUST be Draft. Importing must never publish content automatically. There is no exception via "existing workflow" or "approved rule".

**Import failure / partial-import behavior (new, explicit):**
- If a file contains both valid and invalid records:
  - Invalid records are NEVER saved, never partially saved.
  - Valid records are saved ONLY if the admin explicitly confirms "Import valid records only" after seeing the error list.
  - If admin cancels, nothing is saved.
- Result screen must list per-record: Saved / Rejected + reason for each rejected record.
- Import recovery: admin can download / copy the list of failed records, fix them, and re-import. Re-import must not create duplicates — if a stable ID already exists from a prior successful import, it must be flagged as duplicate ID, not silently overwritten.
- Import transaction safety (v1.2 FIX #6): per-record persistence must be atomic — a record is either saved completely or not saved at all. No partially-saved records. Final report must split records into 3 buckets: Saved / Rejected by validation / Failed during persistence. Re-importing must not overwrite previously saved records.
- Stable-ID conflicts must be detected across the relevant existing content scope (existing DB + other categories per existing schema), not just within the imported file.

Support the existing content categories and their corresponding schemas.

Do not create a second incompatible content format.

## 5. Preview and content organization

The administrator must be able to preview tests, questions, prompts and explanations before publishing.

Provide appropriate organization and filtering using existing content information:

- Module.
- Task where applicable.
- CEFR level.
- Publication status.
- Test or content collection.
- Duplicate/canonical status.

Use stable IDs and existing content metadata.

**Preview permissions (new, explicit):**
- Authorized Admin preview MAY display protected learning material (answer keys, transcripts, explanations, model answers) — because Admin is server-gated.
- Student-facing responses must NEVER display that material before the appropriate submission / reveal conditions. Preview does not change student rules.

**Audio preview (new, explicit):**
- Admin must be able to preview existing Listening audio in Admin (via authorized / signed access, never a public unauthenticated URL).
- If audio reference is missing or broken, Admin must show "Audio missing" and publishing must be blocked until fixed.

Do not expose protected answer keys, transcripts, explanations or model answers to public users before the appropriate submission or reveal conditions.

The Admin preview must be protected by server-side authorization.

**Preview isolation (v1.2):** Admin preview responses must not leak through shared caching or student-facing API responses. Admin preview and student APIs must use separate responses / cache keys. Verify by test.

## 6. Duplicate and CEFR management — MERGED FIX #4

Support the master PRD's requirements:

- Mark questions as duplicates.
- Identify the canonical question.
- Preserve stable question IDs.
- Manage CEFR labels from A1 to C2 where applicable.
- Keep content source and licensing metadata.

**Duplicate validation rules (new, explicit):**
- A duplicate must reference a valid canonical question that exists.
- A question cannot reference itself as canonical.
- No circular duplicate relationships (A → B → A, or longer cycles).
- A canonical question must not itself be marked as a duplicate of another question. Canonical is the root.
- Preserve existing reviewed canonical IDs and existing deduplication rules.
- If the canonical question is edited or unpublished, the duplicate relationship must remain valid or be flagged for admin review — it must not silently point to a deleted / invalid target.

**CEFR rules (new, explicit):**
- Do NOT invent new CEFR rules. Reuse the existing schema: CEFR label belongs to whatever level the existing schema defines (question / prompt / test / collection). If the existing schema is ambiguous, the implementer must report it and use the existing schema's field, not invent a new one.

Do not rely exclusively on exact text matching to determine duplicates. Preserve reviewed canonical IDs and existing deduplication rules.

## 7. Publication workflow

Use two statuses for this task:

| Status | Meaning |
|---|---|
| Draft | Visible only in Admin; not available to students. |
| Published | Available through the appropriate student practice experience and access rules. |

Do not introduce Archived in this version.

### 7.1 Individual publication

- Draft items have a Publish action.
- Published items have an Unpublish action.
- Both actions require confirmation.
- Refresh the displayed status after a successful operation.
- Show clear success or failure feedback.

### 7.2 Publication validation — MERGED FIX #5

A content item cannot be published if required fields are incomplete.

Validation must run on the server against the existing schemas for EVERY content type — Listening, Reading, Writing, Speaking. The server must reject publication when any schema-required field is missing or invalid. Do not invent new examination requirements.

At minimum:
- Prompt/question text exists.
- Correct answer exists where applicable.
- All required MCQ options exist.
- Required Listening audio exists.

Apply the appropriate validation rules to Writing and Speaking prompts using their existing schemas.

Validation must run on the server, not only in the interface.

### 7.3 Bulk publishing

Retain the existing Task B safety rules:

- Allow selecting Draft items.
- Select-all applies only to the current page.
- Maximum page selection: 50.
- Maximum publication operation: 20 items.
- Block operations exceeding 20.
- Require confirmation before publishing.
- Do not provide a Publish All action.
- If some records fail validation, report their individual failures while allowing valid records to proceed.
- Show which items succeeded and which failed.

**Bulk result accuracy (new, explicit):**
Final result must distinguish 3 categories: (1) Successfully published, (2) Validation failures, (3) Other operation failures. Show counts + IDs for each.

### 7.4 Unpublishing

- Unpublish an individual Published item.
- Require confirmation.
- Return it to Draft.
- Do not implement bulk unpublishing in this version.
- Preserve historical attempts and scores.

**Unpublish effect on active sessions — v1.2 CRITICAL FIX #2:**
- Sessions already in progress when an item is unpublished CONTINUE with the snapshot / version they started with — ONLY IF the repository inspection verifies that active sessions actually retain their original question content.
- If inspection shows active sessions do NOT retain a snapshot (they re-fetch live content by ID), the implementer must REPORT this limitation and request owner approval before changing architecture. Do NOT assume snapshot support exists.
- New sessions started after unpublish must NOT include the unpublished item.

## 8. Audit and security — MERGED FIX #6 + Audit reliability

**Audit coverage (expanded):**
Every publication transition must record:
- Administrator identity.
- Timestamp.
- Question/content ID.
- Previous status.
- New status.

In addition, using the existing audit pattern where available, the system must record who created, edited, and imported content and when, so the admin can identify who changed content and when.

**Audit failure behavior — v1.2 FIX #3 (all mutations):**
- Publication: if audit fails, whole operation MUST fail / roll back. No untraceable publications.
- Creation / Editing / Importing: same rule — if the required audit record for that mutation cannot be persisted, that mutation MUST fail / roll back. Do not leave untraceable content changes. If the existing audit system cannot support this for a given mutation type, report it as a blocker, do not silently skip audit.

Use the existing audit-log pattern if one already exists.

**Server-side mutation consistency — v1.2 FIX #4 + #5:**
- Existing-item operations (publish, unpublish, edit): server must re-check (1) ADMIN_EMAILS authorization, (2) current status / current persisted version from DB (do not trust UI), (3) schema validation, before applying change. Stale transitions must be rejected (e.g. publishing an already-Published item).
- New imports: no DB status exists yet — server must instead verify stable-ID uniqueness + apply mandatory Draft status + run authorization + schema checks server-side.
- All operations must perform their applicable authorization and schema checks server-side.
- Concurrent edits: server must compare against the current persisted version (updated_at / version / revision field, or equivalent existing mechanism). If the content changed since the admin loaded it, reject with "Content changed, reload and retry" — never silently overwrite another admin's newer changes. If the repo has no concurrency mechanism, report that limitation, do not silently overwrite.
- Publication retry safety: if admin retries after timeout / uncertain response, retry must NOT create duplicate transitions or duplicate / misleading audit entries. Server must detect already-applied transition (idempotency by checking current status + last audit) and return the existing result.

**Concurrent operations (new, explicit):**
- If two admins attempt to publish / edit the same item at nearly the same time, the server must use the current DB status as truth. Second operation must either be rejected with "Status changed, refresh and retry" or applied only if still valid. No silent overwrite of a changed status.

Security requirements:

- `/admin` remains server-gated.
- Signed-out and unauthorized users receive the existing 404 behavior.
- Use the existing `ADMIN_EMAILS` authorization rule.
- Verify authorization on every server-side content mutation.
- Never rely on hiding buttons as security.
- Protect answer keys and hidden learning material.
- Do not expose private credentials in the Admin interface.
- Preserve the existing guest-trial kill-switch and access rules.

## 9. Technical constraints

These are locked:

- Budget: $0; free tools and plans only.
- Stack: Next.js, TypeScript, Supabase and Vercel.
- Use stable, compatible releases.
- Use `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` as specified by the existing project instructions.
- Never expose secret keys to the browser.
- Never commit `.env.local`.
- Never run `supabase db push`.
- Follow the existing SQL Editor workflow for database changes.
- Do not invent environment variables, routes, tables or database requirements.
- Reuse existing project architecture, components, schemas and authorization helpers wherever possible.

## 10. Implementation instructions — MERGED FIX #7 (DB approval)

Before modifying files:

1. Inspect the repository and current Admin implementation.
2. Identify which question-management capabilities already work.
3. Identify which parts are missing or incomplete.
4. Inspect existing content schemas, import logic, database structures and publication logic.
5. Compare the implementation with this task and the master PRD.
6. Report any conflict between existing implementation and requirements.

Then implement the missing functionality without duplicating working features.

Do not replace working code simply to create a different architecture.

**Database changes (fixed):**
- If a database change is genuinely necessary, explain the exact change and its reason and present it for OWNER APPROVAL before execution. Do not execute it without approval.
- Continue using the existing SQL Editor workflow. No destructive operations. No `supabase db push`.

Keep implementation focused on the Admin question-bank workflow. Do not modify unrelated payment, AI, authentication or public student features.

## 11. Acceptance criteria

The task is complete when:

1. An authorized administrator can add a Listening question.
2. An authorized administrator can add a Reading question.
3. An authorized administrator can add a Writing prompt.
4. An authorized administrator can add a Speaking prompt.
5. An administrator can edit existing content without changing its stable ID.
6. Existing content is loaded correctly in the editor.
7. Invalid content cannot be saved or published incorrectly.
8. JSON import validates records and displays errors before saving.
9. Imported content does not become Published automatically — ALL imports are Draft.
10. The administrator can preview content before publication.
11. CEFR labels can be managed where applicable.
12. Duplicate and canonical-question information can be managed — with no self-reference, no cycles, canonical exists.
13. Individual publishing and unpublishing work.
14. Bulk publishing is limited to 20 items per operation.
15. Invalid bulk records are reported individually — with success / validation-failure / other-failure split.
16. Bulk unpublishing and mass deletion are not available.
17. Publication actions create audit records — and audit failure blocks the publication.
18. Unauthorized users cannot access Admin or execute content mutations.
19. Student answer-key protection remains intact.
20. Historical attempts and scores are preserved.
21. Existing guest-trial and entitlement rules still work.
22. Build, type checking and relevant tests pass.
23. NEW — Editing a Published item does not silently change the live version (versioning or unpublish-first path).
24. NEW — Student-facing responses do not expose protected answers before submission / reveal — verified by test.
25. NEW — Unauthorized requests cannot execute content mutations — verified by test.
26. NEW — Invalid imports cannot create unintended records — verified by test.
27. NEW — Failed publication operations do not leave inconsistent statuses or audit records — verified by test.
28. NEW — Active sessions continue after unpublish; new sessions exclude unpublished items.
29. v1.2 — Historical-content verification: old attempts still display / reference the exact question content originally used, even after item is edited and republished.
30. v1.2 — Active-session verification: test confirms active session continues with original snapshot after unpublish (or limitation reported + owner approval obtained).
31. v1.2 — Concurrent-editing verification: test confirms admin cannot silently overwrite another admin's newer changes.
32. v1.2 — Import persistence-failure handling: defined result when valid records pass validation but DB writes fail — no partial records, accurate Saved / Rejected / Failed report.
33. v1.2 — Audit consistency for all mutations: failure policy verified for creation, editing, importing, not just publication.
34. v1.2 — Publication retry safety: retry after timeout does not create duplicate transitions / audit entries.
35. v1.2 — Preview isolation: Admin preview data cannot leak via cache / student API.
36. v1.2 — Broken audio verification: missing / inaccessible required Listening audio blocks publication — verified by test.

## 12. Final report required

After implementation, provide a concise report containing:

- What already existed.
- What was implemented.
- Files changed.
- Database changes, if any.
- Tests executed and results.
- Acceptance criteria passed or failed.
- Outstanding issues.
- Security findings.

Do not claim completion if any acceptance criterion is unverified.

**Completion condition:** Admin can reliably create, edit, validate, organize, preview, import, publish and unpublish GhostlyTCF examination content without exposing protected answer material or damaging existing student records.
