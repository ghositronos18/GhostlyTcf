import { createHash } from "node:crypto";
import {
  type ContentValidationResult,
  type RawContentInput,
  validateContentFiles,
} from "./validate";

/**
 * Import planning for the content catalogue.
 *
 * The plan is pure data: no network access, no database writes. It maps the
 * camelCase authoring JSON onto the snake_case database columns and fixes the
 * insert order (content version → tests → canonical questions → duplicates →
 * prompt catalogues).
 *
 * `buildImportPlan()` throws when validation fails. Callers should run
 * `validateContentFiles()` first so they can print the full report.
 *
 * The plan contains hidden answer material (correct options, transcripts,
 * model answers) because the database needs it. Never log the whole plan.
 */

export type ImportStatus = "draft" | "published";

export interface ContentVersionRow {
  version: string;
  exam_family: string;
  status: ImportStatus;
  source_license: string;
  checksum_sha256: string;
  published_at: string | null;
}

export interface TestRow {
  id: string;
  content_version: string;
  exam_family: string;
  module: "listening" | "reading";
  title: string;
  test_number: number;
  question_count: number;
  is_guest_eligible: boolean;
}

export interface QuestionRow {
  id: string;
  test_id: string;
  content_version: string;
  module: "listening" | "reading";
  question_number: number;
  cefr_level: string;
  is_duplicate: boolean;
  canonical_question_id: string | null;
  duplicate_frequency: number;
  preview_rank: number | null;
  audio_object_key: string | null;
  passage_text: string | null;
  prompt_text: string;
  options_json: { id: string; text: string }[];
  correct_option_id: string;
  transcript_fr: string | null;
  translation_en: string | null;
  key_sentence: string | null;
  explanation_en: string;
  distractor_explanations: Record<string, string> | null;
  vocabulary_json: { term: string; meaning: string }[] | null;
  source_metadata: Record<string, unknown>;
}

export interface WritingPromptRow {
  id: string;
  content_version: string;
  tache: 1 | 2 | 3;
  category: string;
  title_fr: string;
  instructions_fr: string;
  instructions_en: string | null;
  min_words: number;
  max_words: number;
  guidance_en: string;
  useful_phrases_json: string[];
  vocabulary_json: { term: string; meaning: string }[];
  model_answer_fr: string;
  is_guest_preview: boolean;
}

export interface SpeakingPromptRow {
  id: string;
  content_version: string;
  tache: 1 | 2 | 3;
  category: string;
  title_fr: string;
  instructions_fr: string;
  instructions_en: string | null;
  prep_seconds: number;
  speak_seconds: number;
  rubric_notes: string;
}

export interface ContentImportPlan {
  stats: ContentValidationResult["stats"];
  status: ImportStatus;
  checksum: string;
  contentVersion: ContentVersionRow;
  tests: TestRow[];
  /** Canonical questions first: the self-FK is not deferrable. */
  questions: QuestionRow[];
  writingPrompts: WritingPromptRow[];
  speakingPrompts: SpeakingPromptRow[];
}

/** Deterministic JSON: object keys sorted at every level. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((key) => {
      const encodedKey = JSON.stringify(key) ?? '""';
      return `${encodedKey}:${canonicalJson((value as Record<string, unknown>)[key])}`;
    });
  return `{${entries.join(",")}}`;
}

/** SHA-256 of the canonical authoring payload (independent of key order). */
export function computeContentChecksum(input: RawContentInput): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        listening: input.listening,
        reading: input.reading,
        writing: input.writing,
        speaking: input.speaking,
      }),
      "utf8",
    )
    .digest("hex");
}

export interface BuildImportPlanOptions {
  status?: ImportStatus;
  /** Injectable clock so tests get a stable `published_at`. */
  now?: Date;
}

export function buildImportPlan(
  input: RawContentInput,
  options: BuildImportPlanOptions = {},
): ContentImportPlan {
  const result = validateContentFiles(input);
  if (!result.ok) {
    const firstErrors = result.errors
      .slice(0, 5)
      .map((issue) => `${issue.code} ${issue.path}: ${issue.message}`)
      .join("; ");
    throw new Error(
      `Cannot build an import plan from invalid content (${result.errors.length} error(s)). ${firstErrors}`,
    );
  }

  const { listening, reading, writing, speaking } = result.catalogs;
  if (!listening || !reading || !writing || !speaking) {
    throw new Error("Cannot build an import plan: a catalogue failed to parse.");
  }

  const status = options.status ?? "draft";
  const now = options.now ?? new Date();
  const version = listening.version;
  const examFamily = listening.examFamily;
  const sourceLicense = listening.sourceLicense;
  const checksum = computeContentChecksum(input);

  const contentVersion: ContentVersionRow = {
    version,
    exam_family: examFamily,
    status,
    source_license: sourceLicense,
    checksum_sha256: checksum,
    published_at: status === "published" ? now.toISOString() : null,
  };

  const tests: TestRow[] = [];
  const questionRows: QuestionRow[] = [];

  for (const test of [...listening.tests, ...reading.tests]) {
    tests.push({
      id: test.id,
      content_version: version,
      exam_family: examFamily,
      module: test.module,
      title: test.title,
      test_number: test.testNumber,
      question_count: test.questions.length,
      is_guest_eligible: test.isGuestEligible,
    });

    const rows: QuestionRow[] = test.questions.map((question) => ({
      id: question.id,
      test_id: test.id,
      content_version: version,
      module: test.module,
      question_number: question.questionNumber,
      cefr_level: question.cefrLevel,
      is_duplicate: question.isDuplicate,
      canonical_question_id: question.canonicalQuestionId,
      duplicate_frequency: question.duplicateFrequency,
      preview_rank: question.previewRank,
      audio_object_key: question.audioObjectKey ?? null,
      passage_text: question.passageText ?? null,
      prompt_text: question.promptText,
      options_json: question.options.map((option) => ({ id: option.id, text: option.text })),
      correct_option_id: question.correctOptionId,
      transcript_fr: question.transcriptFr ?? null,
      translation_en: question.translationEn ?? null,
      key_sentence: question.keySentence ?? null,
      explanation_en: question.explanationEn,
      distractor_explanations: question.distractorExplanations ?? null,
      vocabulary_json: question.vocabulary ?? null,
      source_metadata: {},
    }));

    questionRows.push(...rows);
  }

  // Canonical rows must exist before every duplicate that references them,
  // and the self-FK is not deferrable, so partition globally.
  const orderedQuestions: QuestionRow[] = [
    ...questionRows.filter((row) => !row.is_duplicate),
    ...questionRows.filter((row) => row.is_duplicate),
  ];

  const writingPrompts: WritingPromptRow[] = writing.prompts.map((prompt) => ({
    id: prompt.id,
    content_version: version,
    tache: prompt.tache,
    category: prompt.category,
    title_fr: prompt.titleFr,
    instructions_fr: prompt.instructionsFr,
    instructions_en: prompt.instructionsEn ?? null,
    min_words: prompt.minWords,
    max_words: prompt.maxWords,
    guidance_en: prompt.guidanceEn,
    useful_phrases_json: [...prompt.usefulPhrases],
    vocabulary_json: prompt.vocabulary.map((entry) => ({
      term: entry.term,
      meaning: entry.meaning,
    })),
    model_answer_fr: prompt.modelAnswerFr,
    is_guest_preview: prompt.isGuestPreview,
  }));

  const speakingPrompts: SpeakingPromptRow[] = speaking.prompts.map((prompt) => ({
    id: prompt.id,
    content_version: version,
    tache: prompt.tache,
    category: prompt.category,
    title_fr: prompt.titleFr,
    instructions_fr: prompt.instructionsFr,
    instructions_en: prompt.instructionsEn ?? null,
    prep_seconds: prompt.prepSeconds,
    speak_seconds: prompt.speakSeconds,
    rubric_notes: prompt.rubricNotes,
  }));

  return {
    stats: result.stats,
    status,
    checksum,
    contentVersion,
    tests,
    questions: orderedQuestions,
    writingPrompts,
    speakingPrompts,
  };
}

/** Safe, secret-free description of a plan for CLI output. */
export function summarizeImportPlan(plan: ContentImportPlan): string {
  return [
    `version ${plan.contentVersion.version}`,
    `status ${plan.status}`,
    `${plan.tests.length} test(s)`,
    `${plan.questions.length} question(s)`,
    `${plan.writingPrompts.length} writing prompt(s)`,
    `${plan.speakingPrompts.length} speaking prompt(s)`,
    `checksum ${plan.checksum.slice(0, 12)}…`,
  ].join(" · ");
}
