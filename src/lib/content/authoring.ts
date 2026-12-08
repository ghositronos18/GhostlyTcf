import { z } from "zod";

/**
 * Authoring schemas for the GhostlyTCF content files.
 *
 * These schemas are the source of truth for what a content author may write in
 * `data/*.json`. They deliberately include hidden answer material
 * (`correctOptionId`, transcripts, explanations, model answers). Anything that
 * needs to leave the server must be projected through `public.ts`.
 *
 * Object-local rules live here (a correct option must exist, option IDs must be
 * unique, writing word limits must be sane). Cross-record and cross-file rules
 * live in `validate.ts`.
 */

export const CefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
export type CefrLevel = z.infer<typeof CefrLevelSchema>;

export const ExamModuleSchema = z.enum(["listening", "reading"]);
export type ExamModule = z.infer<typeof ExamModuleSchema>;

const SAFE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * IDs become database primary keys and URL segments, so restrict them to a
 * predictable, lowercase slug. This prevents empty IDs, path separators, and
 * accidental whitespace.
 */
export const SafeIdSchema = z
  .string()
  .min(1, "ID is required")
  .superRefine((value, ctx) => {
    if (!SAFE_ID_PATTERN.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: `Unsafe id "${value}". Use lowercase letters, digits, and single hyphens.`,
        params: { issueCode: "UNSAFE_ID" },
      });
    }
  });

export const QuestionOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;

export const VocabularyEntrySchema = z.object({
  term: z.string().min(1),
  meaning: z.string().min(1),
});
export type VocabularyEntry = z.infer<typeof VocabularyEntrySchema>;

export const QuestionSchema = z
  .object({
    id: SafeIdSchema,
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
  })
  .superRefine((question, ctx) => {
    const optionIds = question.options.map((option) => option.id);
    const seen = new Set<string>();

    for (const id of optionIds) {
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: `Duplicate option id "${id}" in question "${question.id}".`,
          params: { issueCode: "DUPLICATE_OPTION_ID" },
        });
      }
      seen.add(id);
    }

    if (!optionIds.includes(question.correctOptionId)) {
      ctx.addIssue({
        code: "custom",
        path: ["correctOptionId"],
        message: `correctOptionId "${question.correctOptionId}" is not one of the question options.`,
        params: { issueCode: "CORRECT_OPTION_NOT_FOUND" },
      });
    }

    for (const key of Object.keys(question.distractorExplanations ?? {})) {
      if (!optionIds.includes(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["distractorExplanations", key],
          message: `Distractor explanation targets unknown option "${key}".`,
          params: { issueCode: "DISTRACTOR_OPTION_NOT_FOUND" },
        });
      }
      if (key === question.correctOptionId) {
        ctx.addIssue({
          code: "custom",
          path: ["distractorExplanations", key],
          message: `Distractor explanation must not target the correct option "${key}".`,
          params: { issueCode: "DISTRACTOR_FOR_CORRECT_OPTION" },
        });
      }
    }
  });
export type Question = z.infer<typeof QuestionSchema>;

export const TestSchema = z.object({
  id: SafeIdSchema,
  module: ExamModuleSchema,
  title: z.string().min(1),
  testNumber: z.number().int().positive(),
  isGuestEligible: z.boolean().default(false),
  questions: z.array(QuestionSchema).min(1),
});
export type Test = z.infer<typeof TestSchema>;

export const PracticeCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  tests: z.array(TestSchema),
});
export type PracticeCatalogFile = z.infer<typeof PracticeCatalogFileSchema>;

const TacheSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const WritingPromptSchema = z
  .object({
    id: SafeIdSchema,
    tache: TacheSchema,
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
  })
  .superRefine((prompt, ctx) => {
    if (prompt.minWords >= prompt.maxWords) {
      ctx.addIssue({
        code: "custom",
        path: ["minWords"],
        message: `minWords (${prompt.minWords}) must be smaller than maxWords (${prompt.maxWords}).`,
        params: { issueCode: "MIN_WORDS_INVALID" },
      });
    }
  });
export type WritingPrompt = z.infer<typeof WritingPromptSchema>;

export const WritingCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  prompts: z.array(WritingPromptSchema),
});
export type WritingCatalogFile = z.infer<typeof WritingCatalogFileSchema>;

export const SpeakingPromptSchema = z.object({
  id: SafeIdSchema,
  tache: TacheSchema,
  category: z.string().min(1),
  titleFr: z.string().min(1),
  instructionsFr: z.string().min(1),
  instructionsEn: z.string().nullable().optional(),
  prepSeconds: z.number().int().min(0),
  speakSeconds: z.number().int().positive(),
  rubricNotes: z.string().min(1),
});
export type SpeakingPrompt = z.infer<typeof SpeakingPromptSchema>;

export const SpeakingCatalogFileSchema = z.object({
  version: z.string().min(1),
  examFamily: z.string().min(1),
  sourceLicense: z.string().min(1),
  prompts: z.array(SpeakingPromptSchema),
});
export type SpeakingCatalogFile = z.infer<typeof SpeakingCatalogFileSchema>;
