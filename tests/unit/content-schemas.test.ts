import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PracticeCatalogFileSchema,
  SpeakingCatalogFileSchema,
  WritingCatalogFileSchema,
} from "@/lib/content/schemas";

describe("starter /data/*.json schema validation", () => {
  it("validates data/listening.json", async () => {
    const raw = await readFile(path.join(process.cwd(), "data", "listening.json"), "utf-8");
    const parsed = PracticeCatalogFileSchema.parse(JSON.parse(raw));
    expect(parsed.tests.length).toBeGreaterThan(0);
    expect(parsed.tests[0]?.module).toBe("listening");
  });

  it("validates data/reading.json", async () => {
    const raw = await readFile(path.join(process.cwd(), "data", "reading.json"), "utf-8");
    const parsed = PracticeCatalogFileSchema.parse(JSON.parse(raw));
    expect(parsed.tests.length).toBeGreaterThan(0);
    expect(parsed.tests[0]?.module).toBe("reading");
  });

  it("validates data/writing.json", async () => {
    const raw = await readFile(path.join(process.cwd(), "data", "writing.json"), "utf-8");
    const parsed = WritingCatalogFileSchema.parse(JSON.parse(raw));
    expect(parsed.prompts.length).toBe(3);
  });

  it("validates data/speaking.json", async () => {
    const raw = await readFile(path.join(process.cwd(), "data", "speaking.json"), "utf-8");
    const parsed = SpeakingCatalogFileSchema.parse(JSON.parse(raw));
    expect(parsed.prompts.length).toBe(3);
  });
});
