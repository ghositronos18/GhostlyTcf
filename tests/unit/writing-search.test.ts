import { describe, expect, it } from "vitest";

import type { PublicWritingPrompt } from "@/lib/content/public";
import {
  countByTache,
  countForTache,
  filterPrompts,
  formatWordRange,
  normalizeSearchText,
  parseTacheParam,
} from "@/lib/writing/search";

function prompt(
  overrides: Partial<PublicWritingPrompt> & Pick<PublicWritingPrompt, "id" | "tache">,
): PublicWritingPrompt {
  return {
    category: "Vie quotidienne",
    titleFr: "Titre",
    instructionsFr: "Instructions",
    instructionsEn: null,
    minWords: 60,
    maxWords: 120,
    guidanceEn: "Guidance",
    usefulPhrases: [],
    vocabulary: [],
    isGuestPreview: true,
    ...overrides,
  };
}

const PROMPTS: PublicWritingPrompt[] = [
  prompt({
    id: "wr-t1-a",
    tache: 1,
    titleFr: "Invitation au déménagement",
    category: "Message personnel",
    instructionsFr: "Écrivez un message pour inviter un ami.",
    instructionsEn: "Write a message inviting a friend.",
  }),
  prompt({
    id: "wr-t1-b",
    tache: 1,
    titleFr: "Excuses à un collègue",
    category: "Message professionnel",
    instructionsFr: "Expliquez votre absence.",
  }),
  prompt({
    id: "wr-t2-a",
    tache: 2,
    titleFr: "Article sur les transports",
    category: "Article",
    instructionsFr: "Rédigez un article sur les transports en commun.",
  }),
  prompt({
    id: "wr-t3-a",
    tache: 3,
    titleFr: "Argumentation sur le télétravail",
    category: "Essai argumenté",
    instructionsFr: "Comparez les avantages et inconvénients.",
  }),
];

describe("normalizeSearchText", () => {
  it("strips accents and lower-cases", () => {
    expect(normalizeSearchText("Déménagement")).toBe("demenagement");
    expect(normalizeSearchText("ÉLÈVE")).toBe("eleve");
  });

  it("collapses whitespace and trims", () => {
    expect(normalizeSearchText("  un   deux  ")).toBe("un deux");
  });
});

describe("filterPrompts", () => {
  const none = new Set<string>();

  it("returns everything for the all tab with no query", () => {
    expect(
      filterPrompts(PROMPTS, {
        tache: 0,
        query: "",
        savedOnly: false,
        savedIds: none,
      }),
    ).toHaveLength(4);
  });

  it("filters by tâche", () => {
    const result = filterPrompts(PROMPTS, {
      tache: 1,
      query: "",
      savedOnly: false,
      savedIds: none,
    });
    expect(result.map((p) => p.id)).toEqual(["wr-t1-a", "wr-t1-b"]);
  });

  it("matches query without accents and across title/instruction", () => {
    const byTitle = filterPrompts(PROMPTS, {
      tache: 0,
      query: "demenagement",
      savedOnly: false,
      savedIds: none,
    });
    expect(byTitle.map((p) => p.id)).toEqual(["wr-t1-a"]);

    const byInstruction = filterPrompts(PROMPTS, {
      tache: 0,
      query: "transports",
      savedOnly: false,
      savedIds: none,
    });
    expect(byInstruction.map((p) => p.id)).toEqual(["wr-t2-a"]);
  });

  it("matches the English instruction too", () => {
    const result = filterPrompts(PROMPTS, {
      tache: 0,
      query: "inviting a friend",
      savedOnly: false,
      savedIds: none,
    });
    expect(result.map((p) => p.id)).toEqual(["wr-t1-a"]);
  });

  it("combines tâche and query", () => {
    const result = filterPrompts(PROMPTS, {
      tache: 1,
      query: "transports",
      savedOnly: false,
      savedIds: none,
    });
    expect(result).toHaveLength(0);
  });

  it("applies the saved-only filter", () => {
    const result = filterPrompts(PROMPTS, {
      tache: 0,
      query: "",
      savedOnly: true,
      savedIds: new Set(["wr-t2-a"]),
    });
    expect(result.map((p) => p.id)).toEqual(["wr-t2-a"]);
  });

  it("preserves input ordering", () => {
    const result = filterPrompts(PROMPTS, {
      tache: 0,
      query: "",
      savedOnly: false,
      savedIds: none,
    });
    expect(result.map((p) => p.id)).toEqual(PROMPTS.map((p) => p.id));
  });
});

describe("countByTache / countForTache", () => {
  it("counts each tab plus the total", () => {
    const counts = countByTache(PROMPTS);
    expect(counts).toEqual({ all: 4, tache1: 2, tache2: 1, tache3: 1 });
  });

  it("maps a filter value to its count", () => {
    const counts = countByTache(PROMPTS);
    expect(countForTache(counts, 0)).toBe(4);
    expect(countForTache(counts, 1)).toBe(2);
    expect(countForTache(counts, 2)).toBe(1);
    expect(countForTache(counts, 3)).toBe(1);
  });
});

describe("formatWordRange", () => {
  it("renders an en dash range", () => {
    expect(formatWordRange(60, 120)).toBe("60\u2013120 words");
  });
});

describe("parseTacheParam", () => {
  it("accepts 1, 2 and 3", () => {
    expect(parseTacheParam("1")).toBe(1);
    expect(parseTacheParam("2")).toBe(2);
    expect(parseTacheParam("3")).toBe(3);
  });

  it("falls back to all for anything else", () => {
    expect(parseTacheParam(undefined)).toBe(0);
    expect(parseTacheParam("0")).toBe(0);
    expect(parseTacheParam("4")).toBe(0);
    expect(parseTacheParam("x")).toBe(0);
  });

  it("uses the first value of an array", () => {
    expect(parseTacheParam(["2", "3"])).toBe(2);
  });
});
