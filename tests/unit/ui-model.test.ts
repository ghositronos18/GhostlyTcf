import { describe, expect, it } from "vitest";

import type { AnswerReveal, AttemptView } from "@/lib/attempts/schemas";
import {
  canCompleteAttempt,
  getNextUnansweredQuestionId,
  getNavigatorItems,
  getOptionText,
  getProgress,
  getReveal,
  getScoreLabel,
  getScorePercent,
  getSelectedOptionId,
  isQuestionAnswered,
  mergeReveal,
  revealsFromReview,
} from "@/lib/attempts/ui-model";

function makeView(
  answered: Record<string, string> = {},
  overrides: Partial<AttemptView["attempt"]> = {},
): AttemptView {
  const questions = [1, 2, 3].map((number) => ({
    id: `q-${number}`,
    questionNumber: number,
    cefrLevel: "A2" as const,
    promptText: `Question ${number}`,
    options: [
      { id: "A", text: `Option A${number}` },
      { id: "B", text: `Option B${number}` },
    ],
    passageText: null,
    audioObjectKey: null,
  }));

  return {
    attempt: {
      id: "attempt-1",
      module: "listening",
      testId: "test-1",
      contentVersion: "v1",
      status: "in_progress",
      score: 0,
      totalQuestions: questions.length,
      cefrEstimate: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      completedAt: null,
      ...overrides,
    },
    test: {
      id: "test-1",
      module: "listening",
      title: "Sample test",
      testNumber: 1,
      isGuestEligible: true,
      questionCount: questions.length,
      questions,
    },
    answers: Object.entries(answered).map(([questionId, selectedOptionId]) => ({
      questionId,
      selectedOptionId,
      answeredAt: "2026-01-01T00:00:00.000Z",
    })),
    review: null,
    resumed: false,
    cefrEstimateIsAdvisory: true,
  };
}

function makeReveal(questionId: string): AnswerReveal {
  return {
    questionId,
    questionNumber: 1,
    selectedOptionId: "A",
    correctOptionId: "B",
    isCorrect: false,
    explanationEn: "Because.",
    transcriptFr: null,
    translationEn: null,
    keySentence: null,
    distractorExplanations: null,
    vocabulary: null,
  };
}

describe("attempt ui-model", () => {
  it("reports progress from the stored answers", () => {
    expect(getProgress(makeView())).toEqual({
      answered: 0,
      total: 3,
      percent: 0,
    });
    expect(getProgress(makeView({ "q-1": "A", "q-2": "B" }))).toEqual({
      answered: 2,
      total: 3,
      percent: 67,
    });
    expect(getProgress(makeView({ "q-1": "A", "q-2": "B", "q-3": "A" }))).toEqual({
      answered: 3,
      total: 3,
      percent: 100,
    });
  });

  it("answers per-question lookups", () => {
    const view = makeView({ "q-2": "B" });
    expect(isQuestionAnswered(view, "q-2")).toBe(true);
    expect(isQuestionAnswered(view, "q-1")).toBe(false);
    expect(getSelectedOptionId(view, "q-2")).toBe("B");
    expect(getSelectedOptionId(view, "q-1")).toBeNull();
  });

  it("finds the next unanswered question, wrapping once", () => {
    expect(getNextUnansweredQuestionId(makeView())).toBe("q-1");
    expect(getNextUnansweredQuestionId(makeView({ "q-1": "A" }))).toBe("q-2");
    // From q-2 with q-3 answered, wrap back to q-1.
    expect(
      getNextUnansweredQuestionId(makeView({ "q-3": "A" }), "q-2"),
    ).toBe("q-1");
    // Everything answered → null.
    expect(
      getNextUnansweredQuestionId(
        makeView({ "q-1": "A", "q-2": "A", "q-3": "A" }),
        "q-1",
      ),
    ).toBeNull();
  });

  it("only completes when every question is answered", () => {
    expect(canCompleteAttempt(makeView())).toBe(false);
    expect(canCompleteAttempt(makeView({ "q-1": "A", "q-2": "A" }))).toBe(false);
    expect(
      canCompleteAttempt(makeView({ "q-1": "A", "q-2": "A", "q-3": "A" })),
    ).toBe(true);
  });

  it("builds navigator items from answers", () => {
    const view = makeView({ "q-2": "B" });
    expect(getNavigatorItems(view)).toEqual([
      { questionId: "q-1", questionNumber: 1, answered: false },
      { questionId: "q-2", questionNumber: 2, answered: true },
      { questionId: "q-3", questionNumber: 3, answered: false },
    ]);
  });

  it("merges reveals immutably and reads them back", () => {
    const first = mergeReveal({}, makeReveal("q-1"));
    const second = mergeReveal(first, makeReveal("q-2"));

    expect(first).not.toBe(second);
    expect(Object.keys(first)).toEqual(["q-1"]);
    expect(Object.keys(second).sort()).toEqual(["q-1", "q-2"]);
    expect(getReveal(second, "q-2")?.questionId).toBe("q-2");
    expect(getReveal(second, "q-3")).toBeNull();
  });

  it("builds a reveal map from the completion review", () => {
    expect(revealsFromReview(null)).toEqual({});
    const review = [makeReveal("q-1"), makeReveal("q-2")];
    expect(Object.keys(revealsFromReview(review)).sort()).toEqual(["q-1", "q-2"]);
  });

  it("resolves option text and score formatting", () => {
    const view = makeView();
    const question = view.test.questions[0];
    if (!question) throw new Error("expected a seeded question");
    expect(getOptionText(question, "B")).toBe("Option B1");
    expect(getOptionText(question, "Z")).toBeNull();
    expect(getOptionText(question, null)).toBeNull();
    expect(getScoreLabel(2, 3)).toBe("2 / 3");
    expect(getScorePercent(2, 3)).toBe(67);
    expect(getScorePercent(0, 0)).toBe(0);
  });
});
