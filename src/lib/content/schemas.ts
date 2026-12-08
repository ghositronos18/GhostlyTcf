import { z } from "zod";

export const CefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
export type CefrLevel = z.infer<typeof CefrLevelSchema>;

export const ExamModuleSchema = z.enum(["listening", "reading"]);
export type ExamModule = z.infer<typeof ExamModuleSchema>;

export const QuestionOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});

export const VocabularyEntrySchema = z.object({
  term: z.string().min(1),
  meaning: z.string().min(1),
});

export const QuestionSchema = z.object({
  id: z.string().min(1),
  questionNumber: z.number().int().positive(),
  cefrLevel: CefrLevelSchema,
  isDuplicate: z.boolean().default(false),
  canonicalQuestionId: z.string().nullable().default(null),
  duplicateFrequency: z.number().int().min(1).default(1),
  previewRank: z.number().int().positive().nullable().default(null),
  audioObjectKey: z.string().nullable().optional(),
  passageText: z.string().nullable().optional(),
  promptText: z.string().min(1),
  options: z.array(QuestionOptionSchema).min(2),
  correctOptionId: z.string().min(1),
  transcriptFr: z.string().nullable().optional(),
  translationEn: z.string().nullable().optional(),
  keySentence: z.string().nullable().optional(),
  explanationEn: z.string().min(1),
  distractorExplanations: z.record(z.string(), z.string()).nullable().optional(),
  vocabulary: z.array(VocabularyEntrySchema).nullable().optional(),
});

export const TestSchema = z.object({
  id: z.string().min(1),
  module: ExamModuleSchema,
  title: z.string().min(1),
  testNumber: z.number().int().positive(),
  isGuestEligible: z.boolean().default(false),
  questions: z.array(QuestionSchema).min(1),
});

export const PracticeCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  tests: z.array(TestSchema),
});

export const WritingPromptSchema = z.object({
  id: z.string().min(1),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  category: z.string().min(1),
  titleFr: z.string().min(1),
  instructionsFr: z.string().min(1),
  instructionsEn: z.string().nullable().optional(),
  minWords: z.number().int().positive(),
  maxWords: z.number().int().positive(),
  guidanceEn: z.string().min(1),
  usefulPhrases: z.array(z.string()).default([]),
  vocabulary: z.array(VocabularyEntrySchema).default([]),
  modelAnswerFr: z.string().min(1),
  isGuestPreview: z.boolean().default(false),
});

export const WritingCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  prompts: z.array(WritingPromptSchema),
});

export const SpeakingPromptSchema = z.object({
  id: z.string().min(1),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  category: z.string().min(1),
  titleFr: z.string().min(1),
  instructionsFr: z.string().min(1),
  instructionsEn: z.string().nullable().optional(),
  prepSeconds: z.number().int().min(0),
  speakSeconds: z.number().int().positive(),
  rubricNotes: z.string().min(1),
});

export const SpeakingCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  prompts: z.array(SpeakingPromptSchema),
});

// Safe public DTOs — never include answer keys, transcripts, or model answers
export interface PublicTestSummary {
  id: string;
  module: ExamModule;
  title: string;
  testNumber: number;
  questionCount: number;
  isGuestEligible: boolean;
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
    hasUniqueUnlock: boolean;
    completedAttempts: number;
    bookmarkCount: number;
  };
  featuredTests: PublicTestSummary[];
  products: PublicProductSummary[];
}
