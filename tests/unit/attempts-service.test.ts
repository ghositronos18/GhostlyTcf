import { describe, expect, it } from "vitest";
import {
  AttemptError,
  completeAttempt,
  getAttemptView,
  startAttempt,
  submitAnswer,
} from "@/lib/attempts/service";
import {
  AttemptViewSchema,
  SubmitAnswerResponseSchema,
} from "@/lib/attempts/schemas";
import { HIDDEN_QUESTION_FIELDS } from "@/lib/content/public";
import {
  buildTest,
  collectKeys,
  createInMemoryAttemptStore,
} from "../support/in-memory-attempt-store";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER_USER = "00000000-0000-4000-8000-000000000002";

function setup() {
  const test = buildTest();
  const store = createInMemoryAttemptStore(test);
  return { test, store };
}

async function capture(promise: Promise<unknown>): Promise<AttemptError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AttemptError) return error;
    throw error;
  }
  throw new Error("Expected the call to reject, but it resolved.");
}

async function answerAll(
  store: ReturnType<typeof createInMemoryAttemptStore>,
  attemptId: string,
  selections: Record<string, string>,
) {
  for (const [questionId, selectedOptionId] of Object.entries(selections)) {
    await submitAnswer(store, {
      userId: USER,
      attemptId,
      questionId,
      selectedOptionId,
    });
  }
}

describe("startAttempt", () => {
  it("creates an in-progress attempt with no hidden material in the payload", async () => {
    const { test, store } = setup();

    const view = await startAttempt(store, { userId: USER, testId: test.id });

    expect(view.resumed).toBe(false);
    expect(view.attempt.status).toBe("in_progress");
    expect(view.attempt.score).toBe(0);
    expect(view.attempt.totalQuestions).toBe(3);
    expect(view.attempt.cefrEstimate).toBeNull();
    expect(view.attempt.completedAt).toBeNull();
    expect(view.answers).toEqual([]);
    expect(view.review).toBeNull();
    expect(view.cefrEstimateIsAdvisory).toBe(true);
    expect(view.test.questions).toHaveLength(3);

    expect(AttemptViewSchema.safeParse(view).success).toBe(true);
    expect(store.createCount).toBe(1);

    const keys = collectKeys(view);
    for (const hidden of HIDDEN_QUESTION_FIELDS) {
      expect(keys.has(hidden)).toBe(false);
    }
  });

  it("resumes the open attempt instead of stacking a duplicate", async () => {
    const { test, store } = setup();

    const first = await startAttempt(store, { userId: USER, testId: test.id });
    const second = await startAttempt(store, { userId: USER, testId: test.id });

    expect(second.resumed).toBe(true);
    expect(second.attempt.id).toBe(first.attempt.id);
    expect(store.createCount).toBe(1);
    expect(store.attempts.size).toBe(1);
  });

  it("rejects an unknown or unpublished test", async () => {
    const { store } = setup();

    const error = await capture(
      startAttempt(store, { userId: USER, testId: "reading-missing-9" }),
    );

    expect(error.status).toBe(404);
    expect(error.code).toBe("test_not_found");
    expect(store.createCount).toBe(0);
  });
});

describe("submitAnswer", () => {
  it("stores the selection and returns that question's reveal", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const response = await submitAnswer(store, {
      userId: USER,
      attemptId: view.attempt.id,
      questionId: "q1",
      selectedOptionId: "b",
    });

    expect(SubmitAnswerResponseSchema.safeParse(response).success).toBe(true);
    expect(response.alreadyAnswered).toBe(false);
    expect(response.attempt.status).toBe("in_progress");
    expect(response.answer.questionId).toBe("q1");
    expect(response.answer.selectedOptionId).toBe("b");
    expect(response.answer.correctOptionId).toBe("a");
    expect(response.answer.isCorrect).toBe(false);
    expect(response.answer.explanationEn).toContain("q1");
  });

  it("keeps the first answer when the same question is submitted again", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    await submitAnswer(store, {
      userId: USER,
      attemptId: view.attempt.id,
      questionId: "q1",
      selectedOptionId: "b",
    });

    const repeat = await submitAnswer(store, {
      userId: USER,
      attemptId: view.attempt.id,
      questionId: "q1",
      selectedOptionId: "a",
    });

    expect(repeat.alreadyAnswered).toBe(true);
    expect(repeat.answer.selectedOptionId).toBe("b");
    expect(repeat.answer.isCorrect).toBe(false);

    const reloaded = await getAttemptView(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });
    expect(reloaded.answers).toHaveLength(1);
    expect(reloaded.answers[0]?.selectedOptionId).toBe("b");
    expect(reloaded.review).toBeNull();
  });

  it("rejects an option that is not part of the question", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const error = await capture(
      submitAnswer(store, {
        userId: USER,
        attemptId: view.attempt.id,
        questionId: "q1",
        selectedOptionId: "z",
      }),
    );

    expect(error.status).toBe(400);
    expect(error.code).toBe("invalid_option");
  });

  it("rejects a question that does not belong to the attempt's test", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const error = await capture(
      submitAnswer(store, {
        userId: USER,
        attemptId: view.attempt.id,
        questionId: "q-does-not-exist",
        selectedOptionId: "a",
      }),
    );

    expect(error.status).toBe(400);
    expect(error.code).toBe("question_not_in_test");
  });

  it("hides another user's attempt behind a 404", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const error = await capture(
      submitAnswer(store, {
        userId: OTHER_USER,
        attemptId: view.attempt.id,
        questionId: "q1",
        selectedOptionId: "a",
      }),
    );

    expect(error.status).toBe(404);
    expect(error.code).toBe("attempt_not_found");
  });
});

describe("completeAttempt", () => {
  it("refuses to complete until every question is answered", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    await answerAll(store, view.attempt.id, { q1: "a" });

    const error = await capture(
      completeAttempt(store, { userId: USER, attemptId: view.attempt.id }),
    );

    expect(error.status).toBe(409);
    expect(error.code).toBe("unanswered_questions");
    expect(error.details).toEqual({
      questionIds: ["q2", "q3"],
      questionNumbers: [2, 3],
    });

    const reloaded = await getAttemptView(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });
    expect(reloaded.attempt.status).toBe("in_progress");
    expect(reloaded.review).toBeNull();
  });

  it("scores server-side, stores the advisory CEFR band, and returns the review", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    // q1 deliberately wrong, then a retry with the correct option must not count.
    await answerAll(store, view.attempt.id, { q1: "b", q2: "a", q3: "a" });
    await submitAnswer(store, {
      userId: USER,
      attemptId: view.attempt.id,
      questionId: "q1",
      selectedOptionId: "a",
    });

    const completed = await completeAttempt(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });

    expect(completed.attempt.status).toBe("completed");
    expect(completed.attempt.score).toBe(2);
    expect(completed.attempt.totalQuestions).toBe(3);
    expect(completed.attempt.cefrEstimate).toBe("B1");
    expect(completed.attempt.completedAt).toEqual(expect.any(String));
    expect(completed.attempt.cefrEstimate).toBeTruthy();
    expect(completed.answers).toHaveLength(3);
    expect(completed.review).toHaveLength(3);
    expect(completed.review?.[0]).toMatchObject({
      questionId: "q1",
      selectedOptionId: "b",
      correctOptionId: "a",
      isCorrect: false,
    });
    expect(completed.review?.[1]?.isCorrect).toBe(true);
    expect(completed.review?.[2]?.isCorrect).toBe(true);
    expect(AttemptViewSchema.safeParse(completed).success).toBe(true);
  });

  it("is idempotent once completed", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });
    await answerAll(store, view.attempt.id, { q1: "a", q2: "a", q3: "a" });

    const first = await completeAttempt(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });
    const second = await completeAttempt(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });

    expect(second.attempt.score).toBe(first.attempt.score);
    expect(second.attempt.completedAt).toBe(first.attempt.completedAt);
    expect(second.review).toHaveLength(3);
  });

  it("rejects new answers after completion", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });
    await answerAll(store, view.attempt.id, { q1: "a", q2: "a", q3: "a" });
    await completeAttempt(store, { userId: USER, attemptId: view.attempt.id });

    const error = await capture(
      submitAnswer(store, {
        userId: USER,
        attemptId: view.attempt.id,
        questionId: "q1",
        selectedOptionId: "b",
      }),
    );

    expect(error.status).toBe(409);
    expect(error.code).toBe("attempt_completed");
  });

  it("refuses an attempt whose content version is no longer published", async () => {
    const test = buildTest();
    const store = createInMemoryAttemptStore(test);
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    test.contentVersion = "test-version-2";

    const error = await capture(
      completeAttempt(store, { userId: USER, attemptId: view.attempt.id }),
    );

    expect(error.status).toBe(409);
    expect(error.code).toBe("attempt_content_unavailable");
  });
});

describe("getAttemptView", () => {
  it("returns the user's own attempt and hides it from another user", async () => {
    const { test, store } = setup();
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const own = await getAttemptView(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });
    expect(own.attempt.id).toBe(view.attempt.id);
    expect(own.review).toBeNull();

    const error = await capture(
      getAttemptView(store, {
        userId: OTHER_USER,
        attemptId: view.attempt.id,
      }),
    );
    expect(error.status).toBe(404);
    expect(error.code).toBe("attempt_not_found");
  });

  it("returns a 404 for an unknown attempt id", async () => {
    const { store } = setup();

    const error = await capture(
      getAttemptView(store, {
        userId: USER,
        attemptId: "11111111-1111-4111-8111-111111111111",
      }),
    );

    expect(error.status).toBe(404);
    expect(error.code).toBe("attempt_not_found");
  });
});

describe("reading attempts", () => {
  /** Reading is the module where the stimulus is public and the key is not. */
  function buildReadingTest() {
    const test = buildTest({ module: "reading", id: "reading-starter-1" });
    test.title = "Reading Starter";
    test.questions = test.questions.map((question, index) => ({
      ...question,
      passageText: `Passage for question ${index + 1}.`,
      // Reading content has no listening-side fields.
      transcriptFr: null,
      translationEn: null,
      keySentence: null,
    }));
    return test;
  }

  it("exposes passages but no answer material before submission", async () => {
    const test = buildReadingTest();
    const store = createInMemoryAttemptStore(test);

    const view = await startAttempt(store, { userId: USER, testId: test.id });

    expect(view.test.module).toBe("reading");
    expect(view.test.questions.map((question) => question.passageText)).toEqual([
      "Passage for question 1.",
      "Passage for question 2.",
      "Passage for question 3.",
    ]);
    expect(view.review).toBeNull();

    const keys = collectKeys(view);
    // The passage is the stimulus, not the answer: it must survive projection.
    expect(keys.has("passageText")).toBe(true);
    for (const hidden of HIDDEN_QUESTION_FIELDS) {
      expect(keys.has(hidden)).toBe(false);
    }

    expect(AttemptViewSchema.safeParse(view).success).toBe(true);
  });

  it("returns the key and explanation only in the per-question reveal", async () => {
    const test = buildReadingTest();
    const store = createInMemoryAttemptStore(test);
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    const response = await submitAnswer(store, {
      userId: USER,
      attemptId: view.attempt.id,
      questionId: "q1",
      selectedOptionId: "a",
    });

    expect(response.answer.correctOptionId).toBe("a");
    expect(response.answer.explanationEn).toContain("q1");
    // Reading has no audio track, so transcript fields stay null.
    expect(response.answer.transcriptFr).toBeNull();

    const reloaded = await getAttemptView(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });
    expect(reloaded.review).toBeNull();
    expect(reloaded.test.questions[0]?.passageText).toBe("Passage for question 1.");
  });

  it("returns the full review after completion", async () => {
    const test = buildReadingTest();
    const store = createInMemoryAttemptStore(test);
    const view = await startAttempt(store, { userId: USER, testId: test.id });

    await answerAll(store, view.attempt.id, { q1: "a", q2: "a", q3: "a" });
    const completed = await completeAttempt(store, {
      userId: USER,
      attemptId: view.attempt.id,
    });

    expect(completed.attempt.status).toBe("completed");
    expect(completed.review).toHaveLength(3);
    expect(completed.review?.[0]?.correctOptionId).toBe("a");
    expect(AttemptViewSchema.safeParse(completed).success).toBe(true);
  });
});
