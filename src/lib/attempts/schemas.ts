import { z } from "zod";
import {
  CefrLevelSchema,
  ExamModuleSchema,
  VocabularyEntrySchema,
} from "@/lib/content/authoring";
import { PublicQuestionSchema } from "@/lib/content/public";

/**
 * Request/response contracts for the attempt endpoints.
 *
 * These schemas are also the leak guardrail: the response DTOs deliberately
 * contain no `correctOptionId`, transcript, explanation, or vocabulary until a
 * reveal is explicitly built by the service. Tests parse every response body
 * with them and separately assert that hidden field names never appear in an
 * in-progress payload.
 */

export const AttemptIdSchema = z.uuid();

export const StartAttemptRequestSchema = z
  .object({
    testId: z.string().trim().min(1).max(120),
  })
  .strict();
export type StartAttemptRequest = z.infer<typeof StartAttemptRequestSchema>;

export const SubmitAnswerRequestSchema = z
  .object({
    questionId: z.string().trim().min(1).max(120),
    selectedOptionId: z.string().trim().min(1).max(40),
  })
  .strict();
export type SubmitAnswerRequest = z.infer<typeof SubmitAnswerRequestSchema>;

export const AttemptSessionSchema = z.object({
  id: z.string().min(1),
  module: ExamModuleSchema,
  testId: z.string().min(1),
  contentVersion: z.string().min(1),
  status: z.enum(["in_progress", "completed"]),
  score: z.number().int().min(0),
  totalQuestions: z.number().int().positive(),
  cefrEstimate: CefrLevelSchema.nullable(),
  createdAt: z.string().min(1),
  completedAt: z.string().nullable(),
});
export type AttemptSession = z.infer<typeof AttemptSessionSchema>;

export const AttemptTestSchema = z.object({
  id: z.string().min(1),
  module: ExamModuleSchema,
  title: z.string().min(1),
  testNumber: z.number().int().positive(),
  isGuestEligible: z.boolean(),
  questionCount: z.number().int().positive(),
  questions: z.array(PublicQuestionSchema).min(1),
});
export type AttemptTest = z.infer<typeof AttemptTestSchema>;

export const AttemptAnswerSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionId: z.string().min(1),
  answeredAt: z.string(),
});
export type AttemptAnswer = z.infer<typeof AttemptAnswerSchema>;

/** The post-submission reveal for a single question. */
export const AnswerRevealSchema = z.object({
  questionId: z.string().min(1),
  questionNumber: z.number().int().positive(),
  selectedOptionId: z.string().min(1),
  correctOptionId: z.string().min(1),
  isCorrect: z.boolean(),
  explanationEn: z.string().min(1),
  transcriptFr: z.string().nullable(),
  translationEn: z.string().nullable(),
  keySentence: z.string().nullable(),
  distractorExplanations: z.record(z.string(), z.string()).nullable(),
  vocabulary: z.array(VocabularyEntrySchema).nullable(),
});
export type AnswerReveal = z.infer<typeof AnswerRevealSchema>;

/**
 * `review` is intentionally `null` while an attempt is in progress: the answer
 * key only travels once every question has been submitted.
 */
export const AttemptViewSchema = z.object({
  attempt: AttemptSessionSchema,
  test: AttemptTestSchema,
  answers: z.array(AttemptAnswerSchema),
  review: z.array(AnswerRevealSchema).nullable(),
  resumed: z.boolean(),
  cefrEstimateIsAdvisory: z.boolean(),
});
export type AttemptView = z.infer<typeof AttemptViewSchema>;

export const SubmitAnswerResponseSchema = z.object({
  attempt: AttemptSessionSchema,
  answer: AnswerRevealSchema,
  alreadyAnswered: z.boolean(),
});
export type SubmitAnswerResponse = z.infer<typeof SubmitAnswerResponseSchema>;
