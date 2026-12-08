import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  PracticeCatalogFileSchema,
  toPublicTest,
} from "@/lib/content/schemas";
import {
  validateContentFiles,
  type RawContentInput,
} from "@/lib/content/validate";

async function readJson(filename: string): Promise<unknown> {
  const raw = await readFile(path.join(process.cwd(), "data", filename), "utf-8");
  return JSON.parse(raw) as unknown;
}

let starter: RawContentInput;

beforeAll(async () => {
  starter = {
    listening: await readJson("listening.json"),
    reading: await readJson("reading.json"),
    writing: await readJson("writing.json"),
    speaking: await readJson("speaking.json"),
  };
});

function cloneInput(): RawContentInput {
  return structuredClone(starter);
}

type AnyRecord = Record<string, unknown>;

function listeningTest(input: RawContentInput): AnyRecord {
  return (input.listening as AnyRecord & { tests: AnyRecord[] }).tests[0]!;
}

function readingTest(input: RawContentInput): AnyRecord {
  return (input.reading as AnyRecord & { tests: AnyRecord[] }).tests[0]!;
}

describe("validateContentFiles — starter catalogue", () => {
  it("passes with exactly two missing-audio warnings", () => {
    const result = validateContentFiles(starter);

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings.map((warning) => warning.code)).toEqual([
      "MISSING_AUDIO",
      "MISSING_AUDIO",
    ]);
    expect(result.stats).toMatchObject({
      contentVersion: "2026.12.07-starter",
      listeningTests: 1,
      listeningQuestions: 2,
      readingTests: 1,
      readingQuestions: 2,
      writingPrompts: 3,
      speakingPrompts: 3,
      uniqueQuestions: 4,
    });
  });
});

describe("validateContentFiles — error detection", () => {
  it("rejects a correctOptionId that is not an option", () => {
    const input = cloneInput();
    (listeningTest(input).questions as AnyRecord[])[0]!.correctOptionId = "Z";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("CORRECT_OPTION_NOT_FOUND");
  });

  it("rejects duplicate question IDs across files", () => {
    const input = cloneInput();
    (readingTest(input).questions as AnyRecord[])[0]!.id = "q-list-01-01";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("DUPLICATE_QUESTION_ID");
  });

  it("rejects a reading question without passageText", () => {
    const input = cloneInput();
    (readingTest(input).questions as AnyRecord[])[0]!.passageText = null;

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("READING_MISSING_PASSAGE");
  });

  it("rejects duplicate previewRank for the same module and CEFR level", () => {
    const input = cloneInput();
    const questions = listeningTest(input).questions as AnyRecord[];
    questions[1]!.cefrLevel = "A2";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("DUPLICATE_PREVIEW_RANK");
  });

  it("rejects a duplicate whose canonical question does not exist", () => {
    const input = cloneInput();
    const question = (listeningTest(input).questions as AnyRecord[])[1]!;
    question.isDuplicate = true;
    question.canonicalQuestionId = "q-does-not-exist";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("UNRESOLVED_CANONICAL_QUESTION");
  });

  it("rejects mismatched content versions", () => {
    const input = cloneInput();
    (input.reading as AnyRecord).version = "2026.12.08-starter";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("VERSION_MISMATCH");
  });

  it("rejects an unsafe ID", () => {
    const input = cloneInput();
    (listeningTest(input) as AnyRecord).id = "Bad Test ID";

    const result = validateContentFiles(input);
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain("UNSAFE_ID");
  });

  it("warns about duplicate vocabulary terms without failing", () => {
    const input = cloneInput();
    const question = (listeningTest(input).questions as AnyRecord[])[0]!;
    const vocabulary = question.vocabulary as AnyRecord[];
    vocabulary.push({ term: vocabulary[0]!.term, meaning: "duplicate" });

    const result = validateContentFiles(input);
    expect(result.ok).toBe(true);
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "DUPLICATE_VOCABULARY_TERM",
    );
  });
});

describe("public projections", () => {
  it("strip every hidden answer field before the payload could reach a client", () => {
    const parsed = PracticeCatalogFileSchema.parse(starter.listening);
    const publicTest = toPublicTest(parsed.tests[0]!);
    const serialized = JSON.stringify(publicTest);

    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("transcriptFr");
    expect(serialized).not.toContain("translationEn");
    expect(serialized).not.toContain("keySentence");
    expect(serialized).not.toContain("explanationEn");
    expect(serialized).not.toContain("distractorExplanations");
    expect(serialized).not.toContain("vocabulary");
  });
});
