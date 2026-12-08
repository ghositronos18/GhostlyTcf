import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildImportPlan,
  computeContentChecksum,
  summarizeImportPlan,
} from "@/lib/content/import-plan";
import type { RawContentInput } from "@/lib/content/validate";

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

function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (value === null || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const reversed: Record<string, unknown> = {};
  for (const key of Object.keys(record).reverse()) {
    reversed[key] = reverseKeys(record[key]);
  }
  return reversed;
}

type AnyRecord = Record<string, unknown>;

describe("buildImportPlan", () => {
  it("maps the starter catalogue onto snake_case rows", () => {
    const fixedNow = new Date("2026-12-08T10:00:00.000Z");
    const plan = buildImportPlan(starter, { status: "published", now: fixedNow });

    expect(plan.status).toBe("published");
    expect(plan.contentVersion).toMatchObject({
      version: "2026.12.07-starter",
      exam_family: "tcf_canada",
      status: "published",
      source_license: "GhostlyTCF Original Sample Content",
      checksum_sha256: plan.checksum,
      published_at: "2026-12-08T10:00:00.000Z",
    });
    expect(plan.checksum).toMatch(/^[0-9a-f]{64}$/);

    expect(plan.tests).toHaveLength(2);
    expect(plan.questions).toHaveLength(4);
    expect(plan.writingPrompts).toHaveLength(3);
    expect(plan.speakingPrompts).toHaveLength(3);

    const question = plan.questions[0]!;
    expect(question).toMatchObject({
      id: "q-list-01-01",
      test_id: "tcf-listening-sample-01",
      content_version: "2026.12.07-starter",
      module: "listening",
      question_number: 1,
      correct_option_id: "B",
    });
    expect(question.options_json).toHaveLength(4);
    expect(question.options_json[0]).toEqual({ id: "A", text: "À la réception de l'hôtel" });
    expect(question.transcript_fr).toContain("point relais");
    expect(question.vocabulary_json).toHaveLength(2);
    expect(question.source_metadata).toEqual({});

    const writing = plan.writingPrompts[0]!;
    expect(writing.min_words).toBe(60);
    expect(writing.max_words).toBe(120);
    expect(writing.model_answer_fr).toContain("Camille");
    expect(writing.useful_phrases_json).toHaveLength(3);

    const speaking = plan.speakingPrompts[1]!;
    expect(speaking.prep_seconds).toBe(120);
    expect(speaking.speak_seconds).toBe(210);

    // No camelCase authoring keys survive into plan rows.
    expect(JSON.stringify(plan.questions)).not.toContain("correctOptionId");
    expect(JSON.stringify(plan.writingPrompts)).not.toContain("modelAnswerFr");
  });

  it("uses exactly the database column names from the initial schema", () => {
    const plan = buildImportPlan(starter);

    expect(Object.keys(plan.contentVersion).sort()).toEqual([
      "checksum_sha256",
      "exam_family",
      "published_at",
      "source_license",
      "status",
      "version",
    ]);
    expect(Object.keys(plan.tests[0]!).sort()).toEqual([
      "content_version",
      "exam_family",
      "id",
      "is_guest_eligible",
      "module",
      "question_count",
      "test_number",
      "title",
    ]);
    expect(Object.keys(plan.questions[0]!).sort()).toEqual([
      "audio_object_key",
      "canonical_question_id",
      "cefr_level",
      "content_version",
      "correct_option_id",
      "distractor_explanations",
      "duplicate_frequency",
      "explanation_en",
      "id",
      "is_duplicate",
      "key_sentence",
      "module",
      "options_json",
      "passage_text",
      "preview_rank",
      "prompt_text",
      "question_number",
      "source_metadata",
      "test_id",
      "transcript_fr",
      "translation_en",
      "vocabulary_json",
    ]);
    expect(Object.keys(plan.writingPrompts[0]!).sort()).toEqual([
      "category",
      "content_version",
      "guidance_en",
      "id",
      "instructions_en",
      "instructions_fr",
      "is_guest_preview",
      "max_words",
      "min_words",
      "model_answer_fr",
      "tache",
      "title_fr",
      "useful_phrases_json",
      "vocabulary_json",
    ]);
    expect(Object.keys(plan.speakingPrompts[0]!).sort()).toEqual([
      "category",
      "content_version",
      "id",
      "instructions_en",
      "instructions_fr",
      "prep_seconds",
      "rubric_notes",
      "speak_seconds",
      "tache",
      "title_fr",
    ]);
  });

  it("defaults to a draft with no published_at timestamp", () => {
    const plan = buildImportPlan(starter);

    expect(plan.status).toBe("draft");
    expect(plan.contentVersion.status).toBe("draft");
    expect(plan.contentVersion.published_at).toBeNull();
  });

  it("orders canonical questions before duplicates", () => {
    const input = structuredClone(starter);
    const listening = (input.listening as AnyRecord & { tests: AnyRecord[] }).tests[0]!;
    const questions = listening.questions as AnyRecord[];
    const duplicate = questions[1]!;
    duplicate.isDuplicate = true;
    duplicate.canonicalQuestionId = questions[0]!.id;
    duplicate.cefrLevel = questions[0]!.cefrLevel;
    duplicate.previewRank = null;

    const plan = buildImportPlan(input, { status: "draft" });
    const firstDuplicate = plan.questions.findIndex((row) => row.is_duplicate);
    const lastCanonical = plan.questions.map((row) => row.is_duplicate).lastIndexOf(false);

    expect(firstDuplicate).toBeGreaterThan(-1);
    expect(lastCanonical).toBeLessThan(firstDuplicate);
    expect(plan.questions[firstDuplicate]).toMatchObject({
      id: duplicate.id,
      canonical_question_id: questions[0]!.id,
      is_duplicate: true,
    });
  });

  it("computes the same checksum regardless of object key order", () => {
    const reordered = reverseKeys(starter) as RawContentInput;
    expect(computeContentChecksum(reordered)).toBe(computeContentChecksum(starter));
  });

  it("refuses to plan invalid content", () => {
    const input = structuredClone(starter);
    (input.reading as AnyRecord).version = "2026.12.08-starter";

    expect(() => buildImportPlan(input)).toThrow(/invalid content/i);
  });

  it("summarizes a plan without exposing answer material", () => {
    const plan = buildImportPlan(starter);
    const summary = summarizeImportPlan(plan);

    expect(summary).toContain("2026.12.07-starter");
    expect(summary).toContain("2 test(s)");
    expect(summary).toContain("4 question(s)");
    expect(summary).not.toContain("Camille");
    expect(summary).not.toContain("point relais");
  });
});
