import { z } from "zod";

/**
 * Request/response contracts for the Writing attempt endpoints.
 *
 * The response DTOs never contain `model_answer_fr`. The only route allowed to
 * return the model answer is `GET /api/writing-attempts/[attemptId]/model-answer`,
 * which reuses `WritingModelAnswerResponseSchema` from the Writing library.
 */

export const WritingAttemptIdSchema = z.uuid();

export const StartWritingAttemptRequestSchema = z
  .object({
    promptId: z.string().trim().min(1).max(120),
  })
  .strict();
export type StartWritingAttemptRequest = z.infer<
  typeof StartWritingAttemptRequestSchema
>;

export const SaveWritingDraftRequestSchema = z
  .object({
    // Kept generous enough for a full Tâche 3 response, small enough to stop
    // an accidental paste bomb. Whitespace is preserved as authored.
    answerText: z.string().max(20_000),
  })
  .strict();
export type SaveWritingDraftRequest = z.infer<
  typeof SaveWritingDraftRequestSchema
>;

export const WritingAttemptSessionSchema = z.object({
  id: z.string().min(1),
  promptId: z.string().min(1),
  contentVersion: z.string().min(1),
  status: z.enum(["draft", "submitted"]),
  submittedAt: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type WritingAttemptSession = z.infer<
  typeof WritingAttemptSessionSchema
>;

/**
 * The review block carries only the learner's own text plus an availability
 * flag. `modelAnswerFr` is deliberately absent: it must be fetched on demand
 * from the gated route after submission.
 */
export const WritingAttemptReviewSchema = z.object({
  answerText: z.string(),
  modelAnswerAvailable: z.boolean(),
});
export type WritingAttemptReview = z.infer<typeof WritingAttemptReviewSchema>;

export const WritingAttemptViewSchema = z.object({
  attempt: WritingAttemptSessionSchema,
  review: WritingAttemptReviewSchema,
  wordCount: z.number().int().min(0),
  resumed: z.boolean(),
});
export type WritingAttemptView = z.infer<typeof WritingAttemptViewSchema>;
