import type {
  WritingAttemptView,
  WritingAttemptSession,
} from "./schemas";
import type {
  WritingAttemptRecord,
  WritingAttemptStore,
} from "./store";
import { countWords } from "./words";

export { countWords };

/**
 * Writing attempt lifecycle: start/resume → save draft → submit → lock.
 *
 * Rules enforced here (PRD Lock v1.0):
 *  - only published prompts are playable;
 *  - resuming returns the most recent attempt for the exact prompt/version;
 *  - a submitted attempt is immutable: later saves are rejected;
 *  - submitting requires a non-empty answer and is first-write-wins;
 *  - the model answer is never part of this view; it stays behind the gated
 *    model-answer route and only after a submitted attempt exists.
 */

export class WritingAttemptError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "WritingAttemptError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function toSession(attempt: WritingAttemptRecord): WritingAttemptSession {
  return {
    id: attempt.id,
    promptId: attempt.promptId,
    contentVersion: attempt.contentVersion,
    status: attempt.status,
    submittedAt: attempt.submittedAt,
    createdAt: attempt.createdAt,
    updatedAt: attempt.updatedAt,
  };
}

function buildView(
  attempt: WritingAttemptRecord,
  resumed: boolean,
): WritingAttemptView {
  return {
    attempt: toSession(attempt),
    review: {
      answerText: attempt.answerText,
      modelAnswerAvailable: attempt.status === "submitted",
    },
    wordCount: countWords(attempt.answerText),
    resumed,
  };
}

export interface StartWritingAttemptResult {
  view: WritingAttemptView;
  /** `true` when a new row was created (POST should answer 201). */
  created: boolean;
}

export interface StartWritingAttemptInput {
  userId: string;
  promptId: string;
}

export async function startOrResumeWritingAttempt(
  store: WritingAttemptStore,
  input: StartWritingAttemptInput,
): Promise<StartWritingAttemptResult> {
  const prompt = await store.findPublishedPrompt(input.promptId);
  if (!prompt) {
    throw new WritingAttemptError(
      404,
      "prompt_not_found",
      "This writing prompt is not available.",
    );
  }

  const existing = await store.findLatestAttempt(
    input.userId,
    prompt.promptId,
    prompt.contentVersion,
  );
  if (existing) {
    return { view: buildView(existing, true), created: false };
  }

  const attempt = await store.createAttempt({
    userId: input.userId,
    promptId: prompt.promptId,
    contentVersion: prompt.contentVersion,
  });

  return { view: buildView(attempt, false), created: true };
}

export interface GetWritingAttemptInput {
  userId: string;
  attemptId: string;
}

export async function getWritingAttemptView(
  store: WritingAttemptStore,
  input: GetWritingAttemptInput,
): Promise<WritingAttemptView> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }
  return buildView(attempt, false);
}

export interface SaveWritingDraftInput extends GetWritingAttemptInput {
  answerText: string;
}

export async function saveWritingDraft(
  store: WritingAttemptStore,
  input: SaveWritingDraftInput,
): Promise<WritingAttemptView> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }
  if (attempt.status === "submitted") {
    throw new WritingAttemptError(
      409,
      "attempt_submitted",
      "This writing attempt has already been submitted and can no longer be edited.",
    );
  }

  const updated = await store.updateDraft({
    attemptId: attempt.id,
    userId: input.userId,
    answerText: input.answerText,
  });

  if (updated) return buildView(updated, false);

  // The row changed under us: most likely a concurrent submit won the race.
  const reread = await store.findAttempt(input.attemptId, input.userId);
  if (reread?.status === "submitted") {
    throw new WritingAttemptError(
      409,
      "attempt_submitted",
      "This writing attempt has already been submitted and can no longer be edited.",
    );
  }
  if (!reread) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }
  throw new WritingAttemptError(
    409,
    "attempt_state_changed",
    "The writing attempt changed while it was being saved. Please reload.",
  );
}

export interface SubmitWritingAttemptInput extends GetWritingAttemptInput {
  /** Injectable for deterministic tests; defaults to now. */
  submittedAt?: string;
}

export async function submitWritingAttempt(
  store: WritingAttemptStore,
  input: SubmitWritingAttemptInput,
): Promise<WritingAttemptView> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }

  // Submitting twice is idempotent: return the stored, locked attempt.
  if (attempt.status === "submitted") {
    return buildView(attempt, false);
  }

  if (countWords(attempt.answerText) === 0) {
    throw new WritingAttemptError(
      400,
      "answer_required",
      "Write an answer before submitting.",
    );
  }

  const submitted = await store.submitAttempt({
    attemptId: attempt.id,
    userId: input.userId,
    submittedAt: input.submittedAt ?? new Date().toISOString(),
  });

  if (submitted) return buildView(submitted, false);

  // A concurrent submit won the race: surface the locked row.
  const reread = await store.findAttempt(input.attemptId, input.userId);
  if (reread?.status === "submitted") return buildView(reread, false);
  if (!reread) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }
  throw new WritingAttemptError(
    409,
    "attempt_state_changed",
    "The writing attempt changed while it was being submitted. Please reload.",
  );
}

export interface ModelAnswerGateInput {
  userId: string;
  attemptId: string;
}

/**
 * Gate for the only model-answer surface.
 *
 * Fails 404 when the attempt does not exist for this user (never confirms
 * another user's row), and 403 unless a submitted attempt exists for the same
 * prompt and content version. Callers then verify the prompt is still
 * published before reading the answer.
 */
export async function requireSubmittedWritingAttempt(
  store: WritingAttemptStore,
  input: ModelAnswerGateInput,
): Promise<WritingAttemptRecord> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new WritingAttemptError(
      404,
      "attempt_not_found",
      "Writing attempt not found.",
    );
  }

  const submitted = await store.hasSubmittedAttempt(
    input.userId,
    attempt.promptId,
    attempt.contentVersion,
  );
  if (!submitted) {
    throw new WritingAttemptError(
      403,
      "model_answer_locked",
      "Submit your writing before viewing the model answer.",
    );
  }

  return attempt;
}
