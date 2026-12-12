import { describe, expect, it } from "vitest";
import {
  AUDIO_BUCKET,
  AUDIO_OBJECTS,
  MAX_AUDIO_BYTES,
  parseArgs,
  planUploads,
  validateAudioFile,
} from "../../scripts/upload-listening-audio.mjs";

/**
 * The upload script is the only supported way to put audio into the private
 * `listening-audio` bucket, so its guard rails are tested directly. The tests
 * cover the pure logic only: nothing touches disk, the network, or Supabase.
 */

describe("upload-listening-audio constants", () => {
  it("targets the private bucket", () => {
    expect(AUDIO_BUCKET).toBe("listening-audio");
  });

  it("limits uploads to 5 MB", () => {
    expect(MAX_AUDIO_BYTES).toBe(5 * 1024 * 1024);
  });

  it("pins exactly the two Task A object keys", () => {
    expect(AUDIO_OBJECTS.map((object) => object.questionId)).toEqual([
      "q-list-01-01",
      "q-list-01-02",
    ]);
    expect(AUDIO_OBJECTS.map((object) => object.objectKey)).toEqual([
      "listening/q-list-01-01-2026.12.07-starter.mp3",
      "listening/q-list-01-02-2026.12.07-starter.mp3",
    ]);
  });

  it("cannot be mutated at runtime", () => {
    expect(Object.isFrozen(AUDIO_OBJECTS)).toBe(true);
    expect(Object.isFrozen(AUDIO_OBJECTS[0])).toBe(true);
  });
});

describe("parseArgs", () => {
  it("defaults to a non-destructive run", () => {
    expect(parseArgs([])).toEqual({
      sourceDir: null,
      overwrite: false,
      dryRun: false,
      help: false,
    });
  });

  it("accepts --source-dir with a separate value", () => {
    expect(parseArgs(["--source-dir", "./audio"]).sourceDir).toBe("./audio");
  });

  it("accepts --source-dir=<value>", () => {
    expect(parseArgs(["--source-dir=./audio"]).sourceDir).toBe("./audio");
  });

  it("parses --dry-run, --overwrite, and --help", () => {
    const args = parseArgs(["--source-dir", "a", "--dry-run", "--overwrite"]);
    expect(args).toMatchObject({ dryRun: true, overwrite: true, help: false });
    expect(parseArgs(["--help"]).help).toBe(true);
  });

  it("rejects an unknown flag instead of silently ignoring it", () => {
    expect(() => parseArgs(["--overwrit"])).toThrow("Unknown argument: --overwrit");
  });

  it("rejects a missing --source-dir value", () => {
    expect(() => parseArgs(["--source-dir"])).toThrow("--source-dir requires a value.");
    expect(() => parseArgs(["--source-dir", "--dry-run"])).toThrow(
      "--source-dir requires a value.",
    );
    expect(() => parseArgs(["--source-dir="])).toThrow("--source-dir requires a value.");
  });
});

describe("validateAudioFile", () => {
  it("accepts a non-empty MP3 under the limit", () => {
    expect(validateAudioFile("q-list-01-01.mp3", 1024)).toEqual({ ok: true });
  });

  it("accepts the extension case-insensitively", () => {
    expect(validateAudioFile("Q-LIST-01-01.MP3", 1024)).toEqual({ ok: true });
  });

  it("accepts exactly 5 MB", () => {
    expect(validateAudioFile("a.mp3", MAX_AUDIO_BYTES)).toEqual({ ok: true });
  });

  it("rejects anything that is not an .mp3", () => {
    for (const name of ["a.wav", "a.mp3.exe", "a", "a.m4a"]) {
      const result = validateAudioFile(name, 1024);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.reason).toBe("File must have an .mp3 extension.");
    }
  });

  it("rejects an empty or non-finite size", () => {
    for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = validateAudioFile("a.mp3", size);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.reason).toBe("File is empty.");
    }
  });

  it("rejects a file over 5 MB", () => {
    const result = validateAudioFile("a.mp3", MAX_AUDIO_BYTES + 1);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe(
      "File is 5.0 MB; the limit is 5 MB.",
    );
  });
});

describe("planUploads", () => {
  it("maps <questionId>.mp3 to the fixed object keys", () => {
    const plan = planUploads(["q-list-01-01.mp3", "q-list-01-02.mp3"]);
    expect(plan.missing).toEqual([]);
    expect(plan.uploads).toEqual([
      {
        questionId: "q-list-01-01",
        objectKey: "listening/q-list-01-01-2026.12.07-starter.mp3",
        description: "A2 — point relais",
        fileName: "q-list-01-01.mp3",
      },
      {
        questionId: "q-list-01-02",
        objectKey: "listening/q-list-01-02-2026.12.07-starter.mp3",
        description: "B1 — réunion déplacée",
        fileName: "q-list-01-02.mp3",
      },
    ]);
  });

  it("matches case-insensitively and keeps the real file name", () => {
    const plan = planUploads(["Q-LIST-01-01.MP3", "q-LIST-01-02.Mp3"]);
    expect(plan.uploads.map((upload) => upload.fileName)).toEqual([
      "Q-LIST-01-01.MP3",
      "q-LIST-01-02.Mp3",
    ]);
  });

  it("ignores unrelated files and reports missing recordings", () => {
    const plan = planUploads(["q-list-01-01.mp3", "notes.txt", "cover.png"]);
    expect(plan.uploads.map((upload) => upload.questionId)).toEqual(["q-list-01-01"]);
    expect(plan.missing.map((object) => object.questionId)).toEqual(["q-list-01-02"]);
  });

  it("reports both recordings when the folder has nothing matching", () => {
    const plan = planUploads([]);
    expect(plan.uploads).toEqual([]);
    expect(plan.missing).toHaveLength(2);
  });
});
