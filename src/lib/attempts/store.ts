import type {
  CefrLevel,
  ExamModule,
  QuestionOption,
  VocabularyEntry,
} from "@/lib/content/authoring";

/**
 * Persistence port for attempts.
 *
 * The service layer depends on this interface only, so the same flow can run
 * against Supabase (production) and an in-memory store (tests) without
 * credentials. The adapter is the only place that knows column names.
 */

export interface AttemptQuestionRecord {
  id: string;
  questionNumber: number;
  cefrLevel: CefrLevel;
  promptText: string;
  options: QuestionOption[];
  passageText: string | null;
  audioObjectKey: string | null;
  correctOptionId: string;
  transcriptFr: string | null;
  translationEn: string | null;
  keySentence: string | null;
  explanationEn: string;
  distractorExplanations: Record<string, string> | null;
  vocabulary: VocabularyEntry[] | null;
  /** Task D: a published question flagged `is_unique` gates the whole test. */
  isUnique: boolean;
}

export interface AttemptTestRecord {
  id: string;
  contentVersion: string;
  module: ExamModule;
  title: string;
  testNumber: number;
  isGuestEligible: boolean;
  questions: AttemptQuestionRecord[];
}

export interface StoredAttemptAnswer {
  selectedOptionId: string;
  answeredAt: string;
}

export type StoredAnswers = Record<string, StoredAttemptAnswer>;

export interface AttemptRecord {
  id: string;
  userId: string;
  module: ExamModule;
  testId: string;
  contentVersion: string;
  status: "in_progress" | "completed";
  score: number;
  totalQuestions: number;
  cefrEstimate: CefrLevel | null;
  answers: StoredAnswers;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewAttemptRecord {
  userId: string;
  module: ExamModule;
  testId: string;
  contentVersion: string;
  totalQuestions: number;
}

export type RecordAnswerResult =
  | { status: "recorded" }
  | { status: "already_answered" }
  | { status: "not_found" }
  | { status: "not_in_progress" }
  | { status: "invalid_question" };

export interface CompletionPatch {
  score: number;
  totalQuestions: number;
  cefrEstimate: CefrLevel;
  completedAt: string;
}

export interface AttemptListOptions {
  limit: number;
  offset: number;
}

export interface AttemptListPage {
  attempts: AttemptRecord[];
  total: number;
}

export interface AttemptStore {
  findPublishedTest(testId: string, contentVersion?: string): Promise<AttemptTestRecord | null>;
  findOpenAttempt(
    userId: string,
    testId: string,
    contentVersion: string,
  ): Promise<AttemptRecord | null>;
  createAttempt(input: NewAttemptRecord): Promise<AttemptRecord>;
  findAttempt(attemptId: string, userId: string): Promise<AttemptRecord | null>;
  recordAnswer(input: {
    attemptId: string;
    userId: string;
    questionId: string;
    selectedOptionId: string;
  }): Promise<RecordAnswerResult>;
  /**
   * Atomically flips an in-progress attempt to completed. Returns `null` when
   * no row matched (a concurrent completion won the race).
   */
  completeAttempt(input: {
    attemptId: string;
    userId: string;
    patch: CompletionPatch;
  }): Promise<AttemptRecord | null>;
  /**
   * Newest-first attempt page for one user, including in-progress rows (they
   * are resumable). `total` is the full row count for the user, not the page.
   */
  listAttempts(
    userId: string,
    options: AttemptListOptions,
  ): Promise<AttemptListPage>;
  /**
   * Task D: server-side entitlement check against `profiles.has_unique_bank`.
   */
  hasActiveEntitlement(userId: string, productId: string): Promise<boolean>;
}
