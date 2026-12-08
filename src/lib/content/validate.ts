import {
  PracticeCatalogFileSchema,
  SpeakingCatalogFileSchema,
  WritingCatalogFileSchema,
  type PracticeCatalogFile,
  type Question,
  type SpeakingCatalogFile,
  type Test,
  type WritingCatalogFile,
} from "./schemas";

/**
 * Cross-file / cross-record content validation.
 *
 * `validateContentFiles()` never throws and never touches the network or the
 * database. It returns stable issue codes, JSON-ish paths, and counts so a CLI
 * can print a human report or machine-readable JSON.
 *
 * Object-local rules (option membership, word limits) are enforced earlier by
 * the Zod schemas; a failure there surfaces as the schema's `issueCode`
 * (`CORRECT_OPTION_NOT_FOUND`, `MIN_WORDS_INVALID`, …) or `SCHEMA_INVALID`.
 */

export type ContentFileKey = "listening" | "reading" | "writing" | "speaking";

export interface RawContentInput {
  listening: unknown;
  reading: unknown;
  writing: unknown;
  speaking: unknown;
}

export interface ContentIssue {
  code: string;
  severity: "error" | "warning";
  path: string;
  message: string;
}

export interface ContentValidationStats {
  contentVersion: string;
  listeningTests: number;
  listeningQuestions: number;
  readingTests: number;
  readingQuestions: number;
  writingPrompts: number;
  speakingPrompts: number;
  uniqueQuestions: number;
}

export interface ContentValidationResult {
  ok: boolean;
  errors: ContentIssue[];
  warnings: ContentIssue[];
  stats: ContentValidationStats;
  catalogs: {
    listening: PracticeCatalogFile | null;
    reading: PracticeCatalogFile | null;
    writing: WritingCatalogFile | null;
    speaking: SpeakingCatalogFile | null;
  };
}

const FILE_LABELS: Record<ContentFileKey, string> = {
  listening: "data/listening.json",
  reading: "data/reading.json",
  writing: "data/writing.json",
  speaking: "data/speaking.json",
};

interface ZodIssueLike {
  path: PropertyKey[];
  message: string;
  params?: { issueCode?: unknown };
}

function pathWith(label: string, segments: PropertyKey[]): string {
  return segments.length === 0 ? label : `${label}.${segments.map(String).join(".")}`;
}

function mapZodIssues(label: string, issues: ZodIssueLike[]): ContentIssue[] {
  return issues.map((issue) => {
    const customCode = issue.params?.issueCode;
    return {
      code: typeof customCode === "string" ? customCode : "SCHEMA_INVALID",
      severity: "error",
      path: pathWith(label, issue.path),
      message: issue.message,
    };
  });
}

interface LocatedTest {
  test: Test;
  label: string;
  path: string;
}

interface LocatedQuestion {
  question: Question;
  module: Test["module"];
  label: string;
  path: string;
}

interface LocatedWritingPrompt {
  id: string;
  minWords: number;
  maxWords: number;
  vocabulary: { term: string; meaning: string }[];
  path: string;
}

interface LocatedSpeakingPrompt {
  id: string;
  path: string;
}

function collectDuplicate(
  errors: ContentIssue[],
  seen: Map<string, string>,
  key: string,
  path: string,
  code: string,
  entity: string,
): void {
  const firstPath = seen.get(key);
  if (firstPath !== undefined) {
    errors.push({
      code,
      severity: "error",
      path,
      message: `Duplicate ${entity} "${key}" (first seen at ${firstPath}).`,
    });
    return;
  }
  seen.set(key, path);
}

function collectVocabularyWarnings(
  warnings: ContentIssue[],
  entries: { term: string; meaning: string }[] | null | undefined,
  path: string,
): void {
  if (!entries || entries.length === 0) return;
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = entry.term.trim().toLowerCase();
    if (seen.has(key)) {
      warnings.push({
        code: "DUPLICATE_VOCABULARY_TERM",
        severity: "warning",
        path,
        message: `Duplicate vocabulary term "${entry.term}".`,
      });
    }
    seen.add(key);
  }
}

export function validateContentFiles(input: RawContentInput): ContentValidationResult {
  const errors: ContentIssue[] = [];
  const warnings: ContentIssue[] = [];

  const listeningParse = PracticeCatalogFileSchema.safeParse(input.listening);
  const readingParse = PracticeCatalogFileSchema.safeParse(input.reading);
  const writingParse = WritingCatalogFileSchema.safeParse(input.writing);
  const speakingParse = SpeakingCatalogFileSchema.safeParse(input.speaking);

  if (!listeningParse.success) {
    errors.push(...mapZodIssues(FILE_LABELS.listening, listeningParse.error.issues));
  }
  if (!readingParse.success) {
    errors.push(...mapZodIssues(FILE_LABELS.reading, readingParse.error.issues));
  }
  if (!writingParse.success) {
    errors.push(...mapZodIssues(FILE_LABELS.writing, writingParse.error.issues));
  }
  if (!speakingParse.success) {
    errors.push(...mapZodIssues(FILE_LABELS.speaking, speakingParse.error.issues));
  }

  const listening = listeningParse.success ? listeningParse.data : null;
  const reading = readingParse.success ? readingParse.data : null;
  const writing = writingParse.success ? writingParse.data : null;
  const speaking = speakingParse.success ? speakingParse.data : null;

  // Content version must be identical across every file.
  const versions = [
    listening?.version,
    reading?.version,
    writing?.version,
    speaking?.version,
  ].filter((value): value is string => Boolean(value));
  const distinctVersions = [...new Set(versions)];
  if (distinctVersions.length > 1) {
    errors.push({
      code: "VERSION_MISMATCH",
      severity: "error",
      path: "version",
      message: `Content files use different versions: ${distinctVersions.join(", ")}.`,
    });
  }

  const examFamilies = [
    listening?.examFamily,
    reading?.examFamily,
    writing?.examFamily,
    speaking?.examFamily,
  ].filter((value): value is string => Boolean(value));
  if (new Set(examFamilies).size > 1) {
    errors.push({
      code: "EXAM_FAMILY_MISMATCH",
      severity: "error",
      path: "examFamily",
      message: `Content files use different exam families: ${[...new Set(examFamilies)].join(", ")}.`,
    });
  }

  const sourceLicenses = [
    listening?.sourceLicense,
    reading?.sourceLicense,
    writing?.sourceLicense,
    speaking?.sourceLicense,
  ].filter((value): value is string => Boolean(value));
  if (new Set(sourceLicenses).size > 1) {
    warnings.push({
      code: "SOURCE_LICENSE_MISMATCH",
      severity: "warning",
      path: "sourceLicense",
      message: `Content files use different source licenses: ${[...new Set(sourceLicenses)].join(", ")}.`,
    });
  }

  // Gather tests.
  const locatedTests: LocatedTest[] = [];
  if (listening) {
    listening.tests.forEach((test, index) => {
      locatedTests.push({
        test,
        label: FILE_LABELS.listening,
        path: `${FILE_LABELS.listening}.tests.${index}`,
      });
    });
  }
  if (reading) {
    reading.tests.forEach((test, index) => {
      locatedTests.push({
        test,
        label: FILE_LABELS.reading,
        path: `${FILE_LABELS.reading}.tests.${index}`,
      });
    });
  }

  const locatedQuestions: LocatedQuestion[] = [];
  for (const located of locatedTests) {
    located.test.questions.forEach((question, index) => {
      locatedQuestions.push({
        question,
        module: located.test.module,
        label: located.label,
        path: `${located.path}.questions.${index}`,
      });
    });
  }

  // Global duplicate test IDs, per-module test numbers.
  const testIds = new Map<string, string>();
  const testNumbers = new Map<string, string>();
  for (const located of locatedTests) {
    collectDuplicate(
      errors,
      testIds,
      located.test.id,
      `${located.path}.id`,
      "DUPLICATE_TEST_ID",
      "test id",
    );
    collectDuplicate(
      errors,
      testNumbers,
      `${located.test.module}:${located.test.testNumber}`,
      `${located.path}.testNumber`,
      "DUPLICATE_TEST_NUMBER",
      "test number in module",
    );
  }

  // Global duplicate question IDs.
  const questionIds = new Map<string, string>();
  for (const located of locatedQuestions) {
    collectDuplicate(
      errors,
      questionIds,
      located.question.id,
      `${located.path}.id`,
      "DUPLICATE_QUESTION_ID",
      "question id",
    );
  }

  // Duplicate question numbers within each test + contiguity warning.
  for (const located of locatedTests) {
    const numbers = new Map<number, string>();
    located.test.questions.forEach((question, index) => {
      const path = `${located.path}.questions.${index}.questionNumber`;
      if (numbers.has(question.questionNumber)) {
        errors.push({
          code: "DUPLICATE_QUESTION_NUMBER",
          severity: "error",
          path,
          message: `Duplicate question number ${question.questionNumber} in test "${located.test.id}".`,
        });
      } else {
        numbers.set(question.questionNumber, path);
      }
    });

    if (located.test.questions.length > 0) {
      const sorted = [...located.test.questions]
        .map((question) => question.questionNumber)
        .sort((a, b) => a - b);
      const contiguous = sorted.every((number, index) => number === index + 1);
      if (!contiguous) {
        warnings.push({
          code: "NON_CONTIGUOUS_QUESTION_NUMBERS",
          severity: "warning",
          path: located.path,
          message: `Question numbers in "${located.test.id}" are not contiguous from 1: [${sorted.join(", ")}].`,
        });
      }
    }
  }

  // Preview ranks must be unique per (module, CEFR level).
  const previewRanks = new Map<string, string>();
  for (const located of locatedQuestions) {
    const rank = located.question.previewRank;
    if (rank === null) continue;
    collectDuplicate(
      errors,
      previewRanks,
      `${located.module}:${located.question.cefrLevel}:${rank}`,
      `${located.path}.previewRank`,
      "DUPLICATE_PREVIEW_RANK",
      "preview rank",
    );
  }

  // Per-question rules.
  const questionIndex = new Map<string, LocatedQuestion>();
  for (const located of locatedQuestions) {
    if (!questionIndex.has(located.question.id)) {
      questionIndex.set(located.question.id, located);
    }
  }

  for (const located of locatedQuestions) {
    const { question } = located;
    const basePath = located.path;

    if (located.module === "reading" && !question.passageText?.trim()) {
      errors.push({
        code: "READING_MISSING_PASSAGE",
        severity: "error",
        path: `${basePath}.passageText`,
        message: `Reading question "${question.id}" has no passageText.`,
      });
    }

    if (located.module === "listening") {
      if (!question.audioObjectKey?.trim()) {
        warnings.push({
          code: "MISSING_AUDIO",
          severity: "warning",
          path: `${basePath}.audioObjectKey`,
          message: `Listening question "${question.id}" has no audioObjectKey.`,
        });
      }
      if (!question.transcriptFr?.trim()) {
        warnings.push({
          code: "MISSING_TRANSCRIPT",
          severity: "warning",
          path: `${basePath}.transcriptFr`,
          message: `Listening question "${question.id}" has no French transcript.`,
        });
      }
    }

    collectVocabularyWarnings(warnings, question.vocabulary, `${basePath}.vocabulary`);

    const canonicalId = question.canonicalQuestionId;
    if (question.isDuplicate) {
      if (!canonicalId) {
        errors.push({
          code: "UNRESOLVED_CANONICAL_QUESTION",
          severity: "error",
          path: `${basePath}.canonicalQuestionId`,
          message: `Duplicate question "${question.id}" has no canonicalQuestionId.`,
        });
      } else if (canonicalId === question.id) {
        errors.push({
          code: "SELF_CANONICAL_QUESTION",
          severity: "error",
          path: `${basePath}.canonicalQuestionId`,
          message: `Question "${question.id}" cannot be its own canonical question.`,
        });
      } else {
        const canonical = questionIndex.get(canonicalId);
        if (!canonical) {
          errors.push({
            code: "UNRESOLVED_CANONICAL_QUESTION",
            severity: "error",
            path: `${basePath}.canonicalQuestionId`,
            message: `Canonical question "${canonicalId}" referenced by "${question.id}" does not exist.`,
          });
        } else if (canonical.question.isDuplicate) {
          errors.push({
            code: "CANONICAL_IS_DUPLICATE",
            severity: "error",
            path: `${basePath}.canonicalQuestionId`,
            message: `Canonical question "${canonicalId}" is itself marked as a duplicate.`,
          });
        } else if (canonical.module !== located.module) {
          errors.push({
            code: "CANONICAL_MODULE_MISMATCH",
            severity: "error",
            path: `${basePath}.canonicalQuestionId`,
            message: `Canonical question "${canonicalId}" is in module "${canonical.module}", not "${located.module}".`,
          });
        } else if (canonical.question.cefrLevel !== question.cefrLevel) {
          errors.push({
            code: "CANONICAL_CEFR_MISMATCH",
            severity: "error",
            path: `${basePath}.canonicalQuestionId`,
            message: `Canonical question "${canonicalId}" is ${canonical.question.cefrLevel}, not ${question.cefrLevel}.`,
          });
        }
      }
    } else if (canonicalId !== null) {
      warnings.push({
        code: "CANONICAL_ON_NON_DUPLICATE",
        severity: "warning",
        path: `${basePath}.canonicalQuestionId`,
        message: `Non-duplicate question "${question.id}" has a canonicalQuestionId.`,
      });
    }
  }

  // Writing prompts.
  const writingIds = new Map<string, string>();
  const locatedWriting: LocatedWritingPrompt[] = [];
  if (writing) {
    writing.prompts.forEach((prompt, index) => {
      const path = `${FILE_LABELS.writing}.prompts.${index}`;
      collectDuplicate(errors, writingIds, prompt.id, `${path}.id`, "DUPLICATE_PROMPT_ID", "writing prompt id");
      locatedWriting.push({
        id: prompt.id,
        minWords: prompt.minWords,
        maxWords: prompt.maxWords,
        vocabulary: prompt.vocabulary,
        path,
      });
      collectVocabularyWarnings(warnings, prompt.vocabulary, `${path}.vocabulary`);
    });
  }
  for (const prompt of locatedWriting) {
    if (prompt.minWords >= prompt.maxWords) {
      // Schema also catches this; keep a defensive check for callers that
      // bypass schema parsing.
      errors.push({
        code: "MIN_WORDS_INVALID",
        severity: "error",
        path: `${prompt.path}.minWords`,
        message: `minWords (${prompt.minWords}) must be smaller than maxWords (${prompt.maxWords}).`,
      });
    }
  }

  // Speaking prompts.
  const speakingIds = new Map<string, string>();
  const locatedSpeaking: LocatedSpeakingPrompt[] = [];
  if (speaking) {
    speaking.prompts.forEach((prompt, index) => {
      const path = `${FILE_LABELS.speaking}.prompts.${index}`;
      collectDuplicate(
        errors,
        speakingIds,
        prompt.id,
        `${path}.id`,
        "DUPLICATE_PROMPT_ID",
        "speaking prompt id",
      );
      locatedSpeaking.push({ id: prompt.id, path });
    });
  }

  const listeningQuestions = listening
    ? listening.tests.reduce((sum, test) => sum + test.questions.length, 0)
    : 0;
  const readingQuestions = reading
    ? reading.tests.reduce((sum, test) => sum + test.questions.length, 0)
    : 0;
  const uniqueQuestions = [...(listening?.tests ?? []), ...(reading?.tests ?? [])].reduce(
    (sum, test) => sum + test.questions.filter((question) => !question.isDuplicate).length,
    0,
  );

  const stats: ContentValidationStats = {
    contentVersion:
      distinctVersions.length === 1 ? distinctVersions[0]! : versions[0] ?? "unknown",
    listeningTests: listening?.tests.length ?? 0,
    listeningQuestions,
    readingTests: reading?.tests.length ?? 0,
    readingQuestions,
    writingPrompts: writing?.prompts.length ?? 0,
    speakingPrompts: speaking?.prompts.length ?? 0,
    uniqueQuestions,
  };

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats,
    catalogs: { listening, reading, writing, speaking },
  };
}

/** Short, stable one-line summary for CLI headers. */
export function formatValidationSummary(result: ContentValidationResult): string {
  const { stats } = result;
  return [
    `version ${stats.contentVersion}`,
    `listening ${stats.listeningTests}t/${stats.listeningQuestions}q`,
    `reading ${stats.readingTests}t/${stats.readingQuestions}q`,
    `writing ${stats.writingPrompts}p`,
    `speaking ${stats.speakingPrompts}p`,
    `${stats.uniqueQuestions} unique`,
  ].join(" · ");
}
