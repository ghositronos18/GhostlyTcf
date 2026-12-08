import { describe, expect, it } from "vitest";
import {
  CEFR_ACCURACY_BANDS,
  estimateCefr,
  isCorrect,
  scoreAttempt,
} from "@/lib/attempts/scoring";

const questions = [
  { id: "q1", correctOptionId: "a" },
  { id: "q2", correctOptionId: "b" },
  { id: "q3", correctOptionId: "c" },
] as const;

describe("isCorrect", () => {
  it("compares the stored selection with the question key", () => {
    expect(isCorrect(questions[0], "a")).toBe(true);
    expect(isCorrect(questions[0], "b")).toBe(false);
  });

  it("is case-sensitive: option ids are exact identifiers", () => {
    expect(isCorrect(questions[0], "A")).toBe(false);
  });
});

describe("scoreAttempt", () => {
  it("counts correct answers and lists unanswered questions in test order", () => {
    const result = scoreAttempt(questions, {
      q1: { selectedOptionId: "a" },
      q2: { selectedOptionId: "c" },
    });

    expect(result.score).toBe(1);
    expect(result.total).toBe(3);
    expect(result.answered).toBe(2);
    expect(result.unansweredQuestionIds).toEqual(["q3"]);
  });

  it("scores an empty attempt as zero with every question unanswered", () => {
    const result = scoreAttempt(questions, {});

    expect(result.score).toBe(0);
    expect(result.answered).toBe(0);
    expect(result.unansweredQuestionIds).toEqual(["q1", "q2", "q3"]);
  });

  it("ignores answer keys that are not questions in the test", () => {
    const result = scoreAttempt(questions, {
      q1: { selectedOptionId: "a" },
      q2: { selectedOptionId: "b" },
      q3: { selectedOptionId: "c" },
      "q-deleted": { selectedOptionId: "a" },
    });

    expect(result.score).toBe(3);
    expect(result.total).toBe(3);
  });
});

describe("estimateCefr", () => {
  it.each([
    [10, 10, "C2"],
    [19, 20, "C2"],
    [17, 20, "C1"],
    [7, 10, "B2"],
    [11, 20, "B1"],
    [2, 5, "A2"],
    [0, 10, "A1"],
  ])("maps %i/%i to %s", (score, total, level) => {
    expect(estimateCefr(score, total)).toBe(level);
  });

  it("returns null for an unscorable attempt", () => {
    expect(estimateCefr(0, 0)).toBeNull();
    expect(estimateCefr(3, -1)).toBeNull();
    expect(estimateCefr(Number.NaN, 10)).toBeNull();
    expect(estimateCefr(10, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("clamps out-of-range ratios into the 0..1 band range", () => {
    expect(estimateCefr(20, 10)).toBe("C2");
    expect(estimateCefr(-5, 10)).toBe("A1");
  });

  it("keeps bands ordered from strictest to loosest", () => {
    const thresholds = CEFR_ACCURACY_BANDS.map((band) => band.minimumAccuracy);
    expect(thresholds).toEqual([...thresholds].sort((a, b) => b - a));
    expect(thresholds.at(-1)).toBe(0);
  });
});
