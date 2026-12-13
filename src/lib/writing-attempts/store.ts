/**
 * Persistence port for Writing attempts.
 *
 * The service layer depends on this interface only, so the same lifecycle runs
 * against Supabase in production and an in-memory store in tests. The adapter
 * is the only place that knows column names.
 */

export type WritingAttemptStatus = "draft" | "submitted";

export interface PublishedWritingPromptRecord {
  promptId: string;
  contentVersion: string;
}

export interface WritingAttemptRecord {
  id: string;
  userId: string;
  promptId: string;
  contentVersion: string;
  answerText: string;
  status: WritingAttemptStatus;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewWritingAttemptRecord {
  userId: string;
  promptId: string;
  contentVersion: string;
}

export interface UpdateWritingDraftInput {
  attemptId: string;
  userId: string;
  answerText: string;
}

export interface SubmitWritingAttemptInput {
  attemptId: string;
  userId: string;
  submittedAt: string;
}

export interface WritingAttemptStore {
  /**
   * Resolves the prompt only while its content version is published. Pass
   * `contentVersion` to pin an older attempt to the exact version it was
   * written against.
   */
  findPublishedPrompt(
    promptId: string,
    contentVersion?: string,
  ): Promise<PublishedWritingPromptRecord | null>;

  /** Most recent attempt for the exact user/prompt/version triple, if any. */
  findLatestAttempt(
    userId: string,
    promptId: string,
    contentVersion: string,
  ): Promise<WritingAttemptRecord | null>;

  createAttempt(input: NewWritingAttemptRecord): Promise<WritingAttemptRecord>;

  findAttempt(
    attemptId: string,
    userId: string,
  ): Promise<WritingAttemptRecord | null>;

  /**
   * Writes the draft text only while the row is still `draft`. Returns `null`
   * when no row matched (not found, other owner, or already submitted), which
   * is the race guard for "save after submit is rejected".
   */
  updateDraft(
    input: UpdateWritingDraftInput,
  ): Promise<WritingAttemptRecord | null>;

  /**
   * Atomically flips `draft` to `submitted`. Returns `null` when no draft row
   * matched (a concurrent submit won, or the row is already submitted).
   */
  submitAttempt(
    input: SubmitWritingAttemptInput,
  ): Promise<WritingAttemptRecord | null>;

  /** True when this user already submitted this prompt at this version. */
  hasSubmittedAttempt(
    userId: string,
    promptId: string,
    contentVersion: string,
  ): Promise<boolean>;
}
