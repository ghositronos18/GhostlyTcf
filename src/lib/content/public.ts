import { z } from "zod";
import {
  CefrLevelSchema,
  QuestionOptionSchema,
  VocabularyEntrySchema,
  type PracticeCatalogFile,
  type Question,
  type SpeakingPrompt,
  type Test,
  type WritingPrompt,
} from "./authoring";

/**
 * Public DTOs — the only shapes allowed to cross the server/client boundary.
 *
 * Hidden answer material is intentionally absent:
 *  - reading/listening: correctOptionId, transcriptFr, translationEn,
 *    keySentence, explanationEn, distractorExplanations, vocabulary
 *  - writing: modelAnswerFr
 *
 * `toPublicQuestion()` / `toPublicTest()` are explicit projections. They never
 * spread the authoring object, so adding a hidden field to the authoring schema
 * cannot leak automatically.
 */

export const PublicQuestionSchema = z.object({
  id: z.string().min(1),
  questionNumber: z.number().int().positive(),
  cefrLevel: CefrLevelSchema,
  promptText: z.string().min(1),
  options: z.array(QuestionOptionSchema).min(2),
  passageText: z.string().nullable(),
  audioObjectKey: z.string().nullable(),
});
export type PublicQuestion = z.infer<typeof PublicQuestionSchema>;

export const PublicTestSchema = z.object({
  id: z.string().min(1),
  module: z.enum(["listening", "reading"]),
  title: z.string().min(1),
  testNumber: z.number().int().positive(),
  isGuestEligible: z.boolean(),
  questions: z.array(PublicQuestionSchema),
});
export type PublicTest = z.infer<typeof PublicTestSchema>;

export const PublicTestSummarySchema = z.object({
  id: z.string().min(1),
  module: z.enum(["listening", "reading"]),
  title: z.string().min(1),
  testNumber: z.number().int().positive(),
  questionCount: z.number().int().min(1),
  isGuestEligible: z.boolean(),
});
export type PublicTestSummary = z.infer<typeof PublicTestSummarySchema>;

export const PublicWritingPromptSchema = z.object({
  id: z.string().min(1),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  category: z.string().min(1),
  titleFr: z.string().min(1),
  instructionsFr: z.string().min(1),
  instructionsEn: z.string().nullable(),
  minWords: z.number().int().positive(),
  maxWords: z.number().int().positive(),
  guidanceEn: z.string().min(1),
  usefulPhrases: z.array(z.string()),
  vocabulary: z.array(VocabularyEntrySchema),
  isGuestPreview: z.boolean(),
});
export type PublicWritingPrompt = z.infer<typeof PublicWritingPromptSchema>;

export const PublicSpeakingPromptSchema = z.object({
  id: z.string().min(1),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  category: z.string().min(1),
  titleFr: z.string().min(1),
  instructionsFr: z.string().min(1),
  instructionsEn: z.string().nullable(),
  prepSeconds: z.number().int().min(0),
  speakSeconds: z.number().int().positive(),
  rubricNotes: z.string().min(1),
});
export type PublicSpeakingPrompt = z.infer<typeof PublicSpeakingPromptSchema>;

/** Hidden fields that must never appear in a question payload. */
export const HIDDEN_QUESTION_FIELDS = [
  "correctOptionId",
  "transcriptFr",
  "translationEn",
  "keySentence",
  "explanationEn",
  "distractorExplanations",
  "vocabulary",
] as const;

/** Hidden fields that must never appear in a writing prompt list payload. */
export const HIDDEN_WRITING_FIELDS = ["modelAnswerFr"] as const;

export function toPublicQuestion(question: Question): PublicQuestion {
  return {
    id: question.id,
    questionNumber: question.questionNumber,
    cefrLevel: question.cefrLevel,
    promptText: question.promptText,
    options: question.options.map((option) => ({ id: option.id, text: option.text })),
    passageText: question.passageText ?? null,
    audioObjectKey: question.audioObjectKey ?? null,
  };
}

export function toPublicTest(test: Test): PublicTest {
  return {
    id: test.id,
    module: test.module,
    title: test.title,
    testNumber: test.testNumber,
    isGuestEligible: test.isGuestEligible,
    questions: test.questions.map(toPublicQuestion),
  };
}

export function toPublicTestSummary(test: Test): PublicTestSummary {
  return {
    id: test.id,
    module: test.module,
    title: test.title,
    testNumber: test.testNumber,
    questionCount: test.questions.length,
    isGuestEligible: test.isGuestEligible,
  };
}

export function toPublicWritingPrompt(prompt: WritingPrompt): PublicWritingPrompt {
  return {
    id: prompt.id,
    tache: prompt.tache,
    category: prompt.category,
    titleFr: prompt.titleFr,
    instructionsFr: prompt.instructionsFr,
    instructionsEn: prompt.instructionsEn ?? null,
    minWords: prompt.minWords,
    maxWords: prompt.maxWords,
    guidanceEn: prompt.guidanceEn,
    usefulPhrases: [...prompt.usefulPhrases],
    vocabulary: prompt.vocabulary.map((entry) => ({ term: entry.term, meaning: entry.meaning })),
    isGuestPreview: prompt.isGuestPreview,
  };
}

export function toPublicSpeakingPrompt(prompt: SpeakingPrompt): PublicSpeakingPrompt {
  return {
    id: prompt.id,
    tache: prompt.tache,
    category: prompt.category,
    titleFr: prompt.titleFr,
    instructionsFr: prompt.instructionsFr,
    instructionsEn: prompt.instructionsEn ?? null,
    prepSeconds: prompt.prepSeconds,
    speakSeconds: prompt.speakSeconds,
    rubricNotes: prompt.rubricNotes,
  };
}

/** Convenience helper for tests: every test in a catalog as a public test. */
export function toPublicTests(catalog: PracticeCatalogFile): PublicTest[] {
  return catalog.tests.map(toPublicTest);
}

export interface PublicProductSummary {
  code: string;
  name: string;
  description: string;
  amountMinor: number;
  currency: "XAF";
  productType: "entitlement" | "ai_credits";
  quantity: number | null;
}

export interface ActiveCreditBatchSummary {
  id: string;
  creditsRemaining: number;
  expiresAt: string;
}

export interface DashboardOverviewData {
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  counts: {
    listeningTests: number;
    listeningQuestions: number;
    readingTests: number;
    readingQuestions: number;
    writingPrompts: number;
    speakingPrompts: number;
    uniqueQuestions: number;
  };
  userSummary: {
    email: string | null;
    aiCreditBalance: number;
    nextExpiry: string | null;
    activeBatches: ActiveCreditBatchSummary[];
    hasUniqueUnlock: boolean;
    completedAttempts: number;
    bookmarkCount: number;
  };
  featuredTests: PublicTestSummary[];
  products: PublicProductSummary[];
}
