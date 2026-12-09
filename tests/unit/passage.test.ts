import { describe, expect, it } from "vitest";

import type { PublicQuestion } from "@/lib/content/public";
import {
  getPassageGroupFor,
  getPassageGroups,
  getPassageRangeLabel,
} from "@/lib/attempts/passage";

function question(
  number: number,
  passageText: string | null,
  id = `q-${number}`,
): PublicQuestion {
  return {
    id,
    questionNumber: number,
    cefrLevel: "B1",
    promptText: `Question ${number}`,
    options: [
      { id: "A", text: "Option A" },
      { id: "B", text: "Option B" },
    ],
    passageText,
    audioObjectKey: null,
  };
}

describe("getPassageGroups", () => {
  it("keeps one group per question when passages differ", () => {
    const groups = getPassageGroups([
      question(1, "Premier texte."),
      question(2, "Deuxième texte."),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]?.key).toBe("q-1");
    expect(groups[0]?.questions.map((q) => q.id)).toEqual(["q-1"]);
    expect(groups[1]?.questions.map((q) => q.id)).toEqual(["q-2"]);
  });

  it("merges contiguous questions with identical text", () => {
    const groups = getPassageGroups([
      question(1, "Texte partagé."),
      question(2, "Texte partagé."),
      question(3, "Texte partagé."),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.key).toBe("q-1");
    expect(groups[0]?.questions).toHaveLength(3);
    expect(groups[0]?.firstQuestionNumber).toBe(1);
    expect(groups[0]?.lastQuestionNumber).toBe(3);
    expect(getPassageRangeLabel(groups[0]!)).toBe("Questions 1–3");
  });

  it("splits identical text that is not adjacent", () => {
    const groups = getPassageGroups([
      question(1, "Texte A."),
      question(2, "Texte B."),
      question(3, "Texte A."),
    ]);

    expect(groups).toHaveLength(3);
    expect(groups.map((group) => group.questions.length)).toEqual([1, 1, 1]);
    // Keys stay unique even though the text repeats.
    expect(new Set(groups.map((group) => group.key)).size).toBe(3);
  });

  it("skips questions without a passage", () => {
    const groups = getPassageGroups([
      question(1, null),
      question(2, "Texte."),
      question(3, "   "),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.questions.map((q) => q.id)).toEqual(["q-2"]);
  });

  it("does not merge across a missing passage", () => {
    const groups = getPassageGroups([
      question(1, "Texte identique."),
      question(2, null),
      question(3, "Texte identique."),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]?.questions.map((q) => q.id)).toEqual(["q-1"]);
    expect(groups[1]?.questions.map((q) => q.id)).toEqual(["q-3"]);
  });

  it("returns no groups for an empty test", () => {
    expect(getPassageGroups([])).toEqual([]);
  });
});

describe("getPassageGroupFor", () => {
  const groups = getPassageGroups([
    question(1, "Texte A."),
    question(2, "Texte A."),
    question(3, "Texte B."),
  ]);

  it("finds the group containing a question", () => {
    expect(getPassageGroupFor(groups, "q-2")?.key).toBe("q-1");
    expect(getPassageGroupFor(groups, "q-3")?.key).toBe("q-3");
  });

  it("returns null for unknown or missing ids", () => {
    expect(getPassageGroupFor(groups, "q-99")).toBeNull();
    expect(getPassageGroupFor(groups, null)).toBeNull();
  });
});

describe("getPassageRangeLabel", () => {
  it("returns null for a single-question group", () => {
    const groups = getPassageGroups([question(1, "Texte.")]);
    expect(getPassageRangeLabel(groups[0]!)).toBeNull();
  });
});
