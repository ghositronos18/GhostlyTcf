import { randomUUID } from "node:crypto";
import type { ExamModule } from "@/lib/content/authoring";
import type {
  AttemptQuestionRecord,
  AttemptRecord,
  AttemptStore,
  AttemptTestRecord,
  StoredAnswers,
} from "@/lib/attempts/store";

/**
 * Test double for `AttemptStore`.
 *
 * Production uses the Supabase adapter (`record_attempt_answer` RPC). The
 * service layer only depends on this interface, so the whole lifecycle can be
 * exercised with the same semantics — including "first answer wins" and the
 * "only flip an in-progress row" completion guard — without credentials.
 */

export interface InMemoryAttemptStore extends AttemptStore {
  readonly attempts: Map<string, AttemptRecord>;
  readonly createCount: number;
}

export interface TestRecordOptions {
  id?: string;
  module?: ExamModule;
  contentVersion?: string;
  questionCount?: number;
  correctOptionId?: string;
}

const OPTIONS = [
  { id: "a", text: "Option A" },
  { id: "b", text: "Option B" },
  { id: "c", text: "Option C" },
] as const;

export function buildQuestion(
  id: string,
  questionNumber: number,
  correctOptionId = "a",
): AttemptQuestionRecord {
  return {
    id,
    questionNumber,
    cefrLevel: "B1",
    promptText: `Prompt for ${id}`,
    options: OPTIONS.map((option) => ({ ...option })),
    passageText: null,
    audioObjectKey: null,
    correctOptionId,
    transcriptFr: "Transcription cachée.",
    translationEn: "Hidden translation.",
    keySentence: "La phrase clé.",
    explanationEn: `Explanation for ${id}.`,
    distractorExplanations: { b: "Distractor B", c: "Distractor C" },
    vocabulary: [{ term: "bonjour", meaning: "hello" }],
  };
}

export function buildTest(options: TestRecordOptions = {}): AttemptTestRecord {
  const questionCount = options.questionCount ?? 3;
  const correctOptionId = options.correctOptionId ?? "a";

  return {
    id: options.id ?? "listening-starter-1",
    contentVersion: options.contentVersion ?? "test-version-1",
    module: options.module ?? "listening",
    title: "Listening Starter",
    testNumber: 1,
    isGuestEligible: false,
    questions: Array.from({ length: questionCount }, (_, index) =>
      buildQuestion(`q${index + 1}`, index + 1, correctOptionId),
    ),
  };
}

function cloneAnswers(answers: StoredAnswers): StoredAnswers {
  return Object.fromEntries(
    Object.entries(answers).map(([questionId, entry]) => [
      questionId,
      { ...entry },
    ]),
  );
}

function cloneAttempt(attempt: AttemptRecord): AttemptRecord {
  return { ...attempt, answers: cloneAnswers(attempt.answers) };
}

export function createInMemoryAttemptStore(
  test: AttemptTestRecord | null,
): InMemoryAttemptStore {
  const attempts = new Map<string, AttemptRecord>();
  let createCount = 0;

  const store: InMemoryAttemptStore = {
    attempts,
    get createCount() {
      return createCount;
    },

    async findPublishedTest(testId) {
      return test && test.id === testId ? test : null;
    },

    async findOpenAttempt(userId, testId, contentVersion) {
      for (const attempt of attempts.values()) {
        if (
          attempt.userId === userId &&
          attempt.testId === testId &&
          attempt.contentVersion === contentVersion &&
          attempt.status === "in_progress"
        ) {
          return cloneAttempt(attempt);
        }
      }
      return null;
    },

    async createAttempt(input) {
      createCount += 1;
      const now = new Date().toISOString();
      const attempt: AttemptRecord = {
        id: randomUUID(),
        userId: input.userId,
        module: input.module,
        testId: input.testId,
        contentVersion: input.contentVersion,
        status: "in_progress",
        score: 0,
        totalQuestions: input.totalQuestions,
        cefrEstimate: null,
        answers: {},
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      attempts.set(attempt.id, attempt);
      return cloneAttempt(attempt);
    },

    async findAttempt(attemptId, userId) {
      const attempt = attempts.get(attemptId);
      if (!attempt || attempt.userId !== userId) return null;
      return cloneAttempt(attempt);
    },

    async recordAnswer(input) {
      const attempt = attempts.get(input.attemptId);
      if (!attempt || attempt.userId !== input.userId) {
        return { status: "not_found" };
      }
      if (attempt.status !== "in_progress") {
        return { status: "not_in_progress" };
      }
      if (attempt.answers[input.questionId]) {
        return { status: "already_answered" };
      }

      attempt.answers = {
        ...attempt.answers,
        [input.questionId]: {
          selectedOptionId: input.selectedOptionId,
          answeredAt: new Date().toISOString(),
        },
      };
      attempt.updatedAt = new Date().toISOString();
      return { status: "recorded" };
    },

    async completeAttempt(input) {
      const attempt = attempts.get(input.attemptId);
      if (!attempt || attempt.userId !== input.userId) return null;
      if (attempt.status !== "in_progress") return null;

      attempt.status = "completed";
      attempt.score = input.patch.score;
      attempt.totalQuestions = input.patch.totalQuestions;
      attempt.cefrEstimate = input.patch.cefrEstimate;
      attempt.completedAt = input.patch.completedAt;
      attempt.updatedAt = new Date().toISOString();
      return cloneAttempt(attempt);
    },

    async listAttempts(userId, options) {
      const limit = Math.min(Math.max(1, Math.trunc(options.limit)), 100);
      const offset = Math.max(0, Math.trunc(options.offset));

      const rows = [...attempts.values()]
        .filter((attempt) => attempt.userId === userId)
        .sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) ||
            left.id.localeCompare(right.id),
        );

      return {
        attempts: rows.slice(offset, offset + limit).map(cloneAttempt),
        total: rows.length,
      };
    },
  };

  return store;
}

/** Collects every object key in a payload, for leak assertions. */
export function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
    return keys;
  }

  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }

  return keys;
}
