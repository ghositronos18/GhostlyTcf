import { describe, expect, it } from "vitest";
import {
  AttemptIdSchema,
  AttemptViewSchema,
  StartAttemptRequestSchema,
  SubmitAnswerRequestSchema,
  SubmitAnswerResponseSchema,
} from "@/lib/attempts/schemas";

const QUESTION = {
  id: "q1",
  questionNumber: 1,
  cefrLevel: "B1",
  promptText: "Quel est le sujet de la conversation ?",
  options: [
    { id: "a", text: "Les vacances" },
    { id: "b", text: "Le travail" },
  ],
  passageText: null,
  audioObjectKey: null,
} as const;

const SESSION = {
  id: "11111111-1111-4111-8111-111111111111",
  module: "listening",
  testId: "listening-starter-1",
  contentVersion: "test-version-1",
  status: "in_progress",
  score: 0,
  totalQuestions: 1,
  cefrEstimate: null,
  createdAt: "2026-12-09T10:00:00.000Z",
  completedAt: null,
} as const;

describe("request schemas", () => {
  it("accept a well-formed start request and trim whitespace", () => {
    const parsed = StartAttemptRequestSchema.parse({
      testId: "  listening-starter-1  ",
    });
    expect(parsed.testId).toBe("listening-starter-1");
  });

  it("reject unknown properties so clients cannot smuggle state", () => {
    expect(() =>
      StartAttemptRequestSchema.parse({
        testId: "listening-starter-1",
        userId: "someone-else",
      }),
    ).toThrow();

    expect(() =>
      SubmitAnswerRequestSchema.parse({
        questionId: "q1",
        selectedOptionId: "a",
        score: 1,
      }),
    ).toThrow();
  });

  it("reject empty identifiers", () => {
    expect(() => StartAttemptRequestSchema.parse({ testId: "   " })).toThrow();
    expect(() =>
      SubmitAnswerRequestSchema.parse({ questionId: "", selectedOptionId: "a" }),
    ).toThrow();
    expect(() =>
      SubmitAnswerRequestSchema.parse({ questionId: "q1", selectedOptionId: "" }),
    ).toThrow();
  });

  it("only accept UUIDs as attempt ids", () => {
    expect(
      AttemptIdSchema.safeParse("11111111-1111-4111-8111-111111111111").success,
    ).toBe(true);
    expect(AttemptIdSchema.safeParse("not-a-uuid").success).toBe(false);
  });
});

describe("response schemas", () => {
  it("parse an in-progress attempt view with no review", () => {
    const view = AttemptViewSchema.parse({
      attempt: SESSION,
      test: {
        id: "listening-starter-1",
        module: "listening",
        title: "Listening Starter",
        testNumber: 1,
        isGuestEligible: false,
        questionCount: 1,
        questions: [QUESTION],
      },
      answers: [],
      review: null,
      resumed: false,
      cefrEstimateIsAdvisory: true,
    });

    expect(view.review).toBeNull();
    expect(view.attempt.status).toBe("in_progress");
  });

  it("parse a completed attempt view with a full reveal", () => {
    const view = AttemptViewSchema.parse({
      attempt: {
        ...SESSION,
        status: "completed",
        score: 1,
        cefrEstimate: "C2",
        completedAt: "2026-12-09T10:05:00.000Z",
      },
      test: {
        id: "listening-starter-1",
        module: "listening",
        title: "Listening Starter",
        testNumber: 1,
        isGuestEligible: false,
        questionCount: 1,
        questions: [QUESTION],
      },
      answers: [
        {
          questionId: "q1",
          selectedOptionId: "a",
          answeredAt: "2026-12-09T10:01:00.000Z",
        },
      ],
      review: [
        {
          questionId: "q1",
          questionNumber: 1,
          selectedOptionId: "a",
          correctOptionId: "a",
          isCorrect: true,
          explanationEn: "The conversation is about holidays.",
          transcriptFr: "Nous partons en vacances.",
          translationEn: "We are going on holiday.",
          keySentence: "Nous partons en vacances.",
          distractorExplanations: { b: "Work is not mentioned." },
          vocabulary: [{ term: "vacances", meaning: "holidays" }],
        },
      ],
      resumed: true,
      cefrEstimateIsAdvisory: true,
    });

    expect(view.review?.[0]?.isCorrect).toBe(true);
  });

  it("require the full reveal in an answer response (no partial leaks/omissions)", () => {
    const valid = {
      attempt: SESSION,
      alreadyAnswered: false,
      answer: {
        questionId: "q1",
        questionNumber: 1,
        selectedOptionId: "a",
        correctOptionId: "a",
        isCorrect: true,
        explanationEn: "Because.",
        transcriptFr: null,
        translationEn: null,
        keySentence: null,
        distractorExplanations: null,
        vocabulary: null,
      },
    };

    expect(SubmitAnswerResponseSchema.safeParse(valid).success).toBe(true);
    expect(
      SubmitAnswerResponseSchema.safeParse({
        ...valid,
        answer: { ...valid.answer, correctOptionId: undefined },
      }).success,
    ).toBe(false);
  });

  it("reject a question payload that omits required public fields", () => {
    expect(() =>
      AttemptViewSchema.parse({
        attempt: SESSION,
        test: {
          id: "listening-starter-1",
          module: "listening",
          title: "Listening Starter",
          testNumber: 1,
          isGuestEligible: false,
          questionCount: 1,
          questions: [{ ...QUESTION, options: [] }],
        },
        answers: [],
        review: null,
        resumed: false,
        cefrEstimateIsAdvisory: true,
      }),
    ).toThrow();
  });
});
