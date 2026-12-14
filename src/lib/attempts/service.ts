import type { PublicQuestion } from "@/lib/content/public";
import type {
  AnswerReveal,
  AttemptAnswer,
  AttemptSession,
  AttemptTest,
  AttemptView,
  SubmitAnswerResponse,
} from "./schemas";
import { estimateCefr, scoreAttempt } from "./scoring";
import type {
  AttemptQuestionRecord,
  AttemptRecord,
  AttemptStore,
  AttemptTestRecord,
} from "./store";

/**
 * Attempt lifecycle: start/resume → submit answers → complete.
 *
 * Rules enforced here (PRD §5.1–5.2, §10.2):
 *  - only published content is playable;
 *  - hidden answer material is returned only as a per-question reveal after
 *    that question's answer is stored, or as the full review after completion;
 *  - the score is computed server-side from stored option IDs;
 *  - the first answer for a question wins, so retrying a submission cannot
 *    rewrite history;
 *  - completion requires every question to be answered.
 */

/**
 * Task D: the single product that unlocks Unique Questions. Kept as a literal
 * so the attempt service stays independent of the payments module (and can be
 * unit-tested without server-only payment config).
 */
export const UNIQUE_QUESTIONS_PRODUCT_ID = "unique_bank_unlock";

export class AttemptError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AttemptError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function toSession(attempt: AttemptRecord): AttemptSession {
  return {
    id: attempt.id,
    module: attempt.module,
    testId: attempt.testId,
    contentVersion: attempt.contentVersion,
    status: attempt.status,
    score: attempt.score,
    totalQuestions: attempt.totalQuestions,
    cefrEstimate: attempt.cefrEstimate,
    createdAt: attempt.createdAt,
    completedAt: attempt.completedAt,
  };
}

function toPublicQuestion(question: AttemptQuestionRecord): PublicQuestion {
  return {
    id: question.id,
    questionNumber: question.questionNumber,
    cefrLevel: question.cefrLevel,
    promptText: question.promptText,
    options: question.options.map((option) => ({
      id: option.id,
      text: option.text,
    })),
    passageText: question.passageText,
    audioObjectKey: question.audioObjectKey,
  };
}

function toTest(test: AttemptTestRecord): AttemptTest {
  return {
    id: test.id,
    module: test.module,
    title: test.title,
    testNumber: test.testNumber,
    isGuestEligible: test.isGuestEligible,
    questionCount: test.questions.length,
    questions: test.questions.map(toPublicQuestion),
  };
}

function toAnswerList(
  attempt: AttemptRecord,
  test: AttemptTestRecord,
): AttemptAnswer[] {
  const answers: AttemptAnswer[] = [];
  for (const question of test.questions) {
    const stored = attempt.answers[question.id];
    if (stored) {
      answers.push({
        questionId: question.id,
        selectedOptionId: stored.selectedOptionId,
        answeredAt: stored.answeredAt,
      });
    }
  }
  return answers;
}

function buildReveal(
  question: AttemptQuestionRecord,
  selectedOptionId: string,
): AnswerReveal {
  return {
    questionId: question.id,
    questionNumber: question.questionNumber,
    selectedOptionId,
    correctOptionId: question.correctOptionId,
    isCorrect: question.correctOptionId === selectedOptionId,
    explanationEn: question.explanationEn,
    transcriptFr: question.transcriptFr,
    translationEn: question.translationEn,
    keySentence: question.keySentence,
    distractorExplanations: question.distractorExplanations,
    vocabulary: question.vocabulary,
  };
}

function buildView(
  attempt: AttemptRecord,
  test: AttemptTestRecord,
  resumed: boolean,
): AttemptView {
  const review =
    attempt.status === "completed"
      ? test.questions.flatMap((question) => {
          const stored = attempt.answers[question.id];
          return stored ? [buildReveal(question, stored.selectedOptionId)] : [];
        })
      : null;

  return {
    attempt: toSession(attempt),
    test: toTest(test),
    answers: toAnswerList(attempt, test),
    review,
    resumed,
    cefrEstimateIsAdvisory: true,
  };
}

async function requireTest(
  store: AttemptStore,
  attempt: AttemptRecord,
): Promise<AttemptTestRecord> {
  // Legacy rows may carry no content version; fall back to the published
  // lookup instead of rejecting them for a version mismatch.
  const contentVersion = attempt.contentVersion || undefined;
  const test = await store.findPublishedTest(attempt.testId, contentVersion);
  if (!test || (contentVersion && test.contentVersion !== contentVersion)) {
    throw new AttemptError(
      409,
      "attempt_content_unavailable",
      "This test content is no longer available.",
    );
  }
  if (test.questions.length === 0) {
    throw new AttemptError(
      409,
      "attempt_content_unavailable",
      "This test has no playable questions.",
    );
  }
  return test;
}

/**
 * Task D test-level gate (spec §12). A test is locked when any *published*
 * question row carries `is_unique = true`; `findPublishedTest` already filters
 * to published questions and loads the real `is_unique` column, so a
 * client-supplied flag can never influence this decision. Only `has_unique_bank`
 * in `profiles` grants access.
 */
async function requireUniqueQuestionAccess(
  store: AttemptStore,
  userId: string,
  test: AttemptTestRecord,
): Promise<void> {
  if (!test.questions.some((question) => question.isUnique)) return;

  const unlocked = await store.hasActiveEntitlement(
    userId,
    UNIQUE_QUESTIONS_PRODUCT_ID,
  );
  if (!unlocked) {
    throw new AttemptError(
      402,
      "unique_questions_locked",
      "Unlock Unique Questions to access this test.",
    );
  }
}

export interface StartAttemptInput {
  userId: string;
  testId: string;
}

export async function startAttempt(
  store: AttemptStore,
  input: StartAttemptInput,
): Promise<AttemptView> {
  const test = await store.findPublishedTest(input.testId);
  if (!test) {
    throw new AttemptError(404, "test_not_found", "This test is not available.");
  }
  if (test.questions.length === 0) {
    throw new AttemptError(
      409,
      "attempt_content_unavailable",
      "This test has no playable questions.",
    );
  }

  await requireUniqueQuestionAccess(store, input.userId, test);

  // Resume instead of stacking duplicate open attempts for the same test.
  const open = await store.findOpenAttempt(
    input.userId,
    test.id,
    test.contentVersion,
  );
  if (open) return buildView(open, test, true);

  const attempt = await store.createAttempt({
    userId: input.userId,
    module: test.module,
    testId: test.id,
    contentVersion: test.contentVersion,
    totalQuestions: test.questions.length,
  });

  return buildView(attempt, test, false);
}

export interface GetAttemptInput {
  userId: string;
  attemptId: string;
}

export async function getAttemptView(
  store: AttemptStore,
  input: GetAttemptInput,
): Promise<AttemptView> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new AttemptError(404, "attempt_not_found", "Attempt not found.");
  }
  const test = await requireTest(store, attempt);
  await requireUniqueQuestionAccess(store, input.userId, test);
  return buildView(attempt, test, false);
}

export interface SubmitAnswerInput {
  userId: string;
  attemptId: string;
  questionId: string;
  selectedOptionId: string;
}

export async function submitAnswer(
  store: AttemptStore,
  input: SubmitAnswerInput,
): Promise<SubmitAnswerResponse> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new AttemptError(404, "attempt_not_found", "Attempt not found.");
  }
  if (attempt.status !== "in_progress") {
    throw new AttemptError(
      409,
      "attempt_completed",
      "This attempt is already completed.",
    );
  }

  const test = await requireTest(store, attempt);
  await requireUniqueQuestionAccess(store, input.userId, test);
  const question = test.questions.find((entry) => entry.id === input.questionId);
  if (!question) {
    throw new AttemptError(
      400,
      "question_not_in_test",
      "That question does not belong to this test.",
    );
  }
  if (!question.options.some((option) => option.id === input.selectedOptionId)) {
    throw new AttemptError(
      400,
      "invalid_option",
      "The selected option is not valid for this question.",
    );
  }

  const result = await store.recordAnswer({
    attemptId: attempt.id,
    userId: input.userId,
    questionId: question.id,
    selectedOptionId: input.selectedOptionId,
  });

  if (result.status === "not_found") {
    throw new AttemptError(404, "attempt_not_found", "Attempt not found.");
  }
  if (result.status === "not_in_progress") {
    throw new AttemptError(
      409,
      "attempt_completed",
      "This attempt is already completed.",
    );
  }
  if (result.status === "invalid_question") {
    throw new AttemptError(
      400,
      "question_not_in_test",
      "That question does not belong to this test.",
    );
  }

  // Re-read so the reveal reflects the stored (first) answer, not this request.
  const updated = await store.findAttempt(input.attemptId, input.userId);
  const stored = updated?.answers[question.id];
  if (!updated || !stored) {
    throw new AttemptError(
      409,
      "answer_not_recorded",
      "The answer could not be recorded. Please retry.",
    );
  }

  return {
    attempt: toSession(updated),
    answer: buildReveal(question, stored.selectedOptionId),
    alreadyAnswered: result.status === "already_answered",
  };
}

export interface CompleteAttemptInput {
  userId: string;
  attemptId: string;
}

export async function completeAttempt(
  store: AttemptStore,
  input: CompleteAttemptInput,
): Promise<AttemptView> {
  const attempt = await store.findAttempt(input.attemptId, input.userId);
  if (!attempt) {
    throw new AttemptError(404, "attempt_not_found", "Attempt not found.");
  }

  const test = await requireTest(store, attempt);
  await requireUniqueQuestionAccess(store, input.userId, test);

  // Completing twice is idempotent: return the stored result, do not recompute.
  if (attempt.status === "completed") {
    return buildView(attempt, test, false);
  }

  const scored = scoreAttempt(test.questions, attempt.answers);
  if (scored.unansweredQuestionIds.length > 0) {
    throw new AttemptError(
      409,
      "unanswered_questions",
      "Answer every question before completing the attempt.",
      {
        questionIds: scored.unansweredQuestionIds,
        questionNumbers: test.questions
          .filter((question) => scored.unansweredQuestionIds.includes(question.id))
          .map((question) => question.questionNumber),
      },
    );
  }

  const cefrEstimate = estimateCefr(scored.score, scored.total);
  if (!cefrEstimate) {
    throw new AttemptError(
      409,
      "attempt_content_unavailable",
      "This attempt cannot be scored.",
    );
  }

  const completed = await store.completeAttempt({
    attemptId: attempt.id,
    userId: input.userId,
    patch: {
      score: scored.score,
      totalQuestions: scored.total,
      cefrEstimate,
      completedAt: new Date().toISOString(),
    },
  });

  if (completed) return buildView(completed, test, false);

  // A concurrent completion won the race; surface its result if it exists.
  const reread = await store.findAttempt(input.attemptId, input.userId);
  if (reread?.status === "completed") return buildView(reread, test, false);

  throw new AttemptError(
    409,
    "attempt_state_changed",
    "The attempt changed while it was being completed. Please reload.",
  );
}
