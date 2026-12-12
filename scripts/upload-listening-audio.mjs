#!/usr/bin/env node
/**
 * Upload the Task A Listening recordings to the private `listening-audio`
 * bucket with the service role.
 *
 * Why a script: browsers never upload audio, and the bucket has no client write
 * policy. Migration 009 makes the bucket private, so the content must already be
 * in place before a Listening question can pass the publish validation
 * (`Listening audio is missing.`). This script is the one supported path.
 *
 * It is deliberately strict:
 *   * only the two fixed object keys below are ever written;
 *   * each source file must be `.mp3` and at most 5 MB;
 *   * it refuses to overwrite an existing object unless `--overwrite` is given;
 *   * it validates every file before uploading any of them.
 *
 * Usage (set the keys in `.env.local`, never paste them into a shell prompt):
 *
 *   npm run upload:listening-audio -- --source-dir ./audio --dry-run
 *   npm run upload:listening-audio -- --source-dir ./audio
 *   npm run upload:listening-audio -- --source-dir ./audio --overwrite
 *
 * `--source-dir` must contain files named after the question id:
 *
 *   audio/q-list-01-01.mp3   -> listening/q-list-01-01-2026.12.07-starter.mp3
 *   audio/q-list-01-02.mp3   -> listening/q-list-01-02-2026.12.07-starter.mp3
 *
 * Exit codes: 0 = success, 1 = validation/upload failure, 2 = not configured.
 * Never prints secret keys or the project URL.
 */

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(process.cwd());

export const AUDIO_BUCKET = "listening-audio";
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

/** The only objects this script may write. Keys are fixed by the content. */
export const AUDIO_OBJECTS = Object.freeze([
  Object.freeze({
    questionId: "q-list-01-01",
    objectKey: "listening/q-list-01-01-2026.12.07-starter.mp3",
    description: "A2 — point relais",
  }),
  Object.freeze({
    questionId: "q-list-01-02",
    objectKey: "listening/q-list-01-02-2026.12.07-starter.mp3",
    description: "B1 — réunion déplacée",
  }),
]);

const PLACEHOLDER = /placeholder|your-project-id|example\.supabase\.co/i;

// ---------------------------------------------------------------------------
// pure logic (unit-tested without touching disk or network)
// ---------------------------------------------------------------------------

/**
 * Parses CLI flags. Throws on an unknown flag so a typo can never silently
 * disable `--overwrite` or `--dry-run`.
 */
export function parseArgs(argv) {
  const parsed = { sourceDir: null, overwrite: false, dryRun: false, help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--source-dir") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error("--source-dir requires a value.");
      parsed.sourceDir = value;
      index += 1;
    } else if (arg.startsWith("--source-dir=")) {
      const value = arg.slice("--source-dir=".length);
      if (!value) throw new Error("--source-dir requires a value.");
      parsed.sourceDir = value;
    } else if (arg === "--overwrite") {
      parsed.overwrite = true;
    } else if (arg === "--dry-run") {
      parsed.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

/**
 * Validates one source file. Extension and size are checked here so the same
 * rules apply on a dry run and a real upload.
 */
export function validateAudioFile(fileName, sizeBytes) {
  if (!/\.mp3$/i.test(fileName)) {
    return { ok: false, reason: "File must have an .mp3 extension." };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, reason: "File is empty." };
  }
  if (sizeBytes > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      reason: `File is ${(sizeBytes / (1024 * 1024)).toFixed(1)} MB; the limit is 5 MB.`,
    };
  }
  return { ok: true };
}

/**
 * Matches the available file names in `--source-dir` to the fixed object keys.
 * Matching is on `<questionId>.mp3`, case-insensitively; unrelated files are
 * ignored. `missing` lists the question ids that have no source file.
 */
export function planUploads(availableFileNames) {
  const byLowerName = new Map();
  for (const name of availableFileNames) {
    const lower = name.toLowerCase();
    if (!byLowerName.has(lower)) byLowerName.set(lower, name);
  }

  const uploads = [];
  const missing = [];

  for (const object of AUDIO_OBJECTS) {
    const expected = `${object.questionId.toLowerCase()}.mp3`;
    const fileName = byLowerName.get(expected);
    if (!fileName) {
      missing.push(object);
      continue;
    }
    uploads.push({ ...object, fileName });
  }

  return { uploads, missing };
}

function usage() {
  return [
    "Upload the two Task A Listening recordings to the private bucket.",
    "",
    "  npm run upload:listening-audio -- --source-dir <dir> [--dry-run] [--overwrite]",
    "",
    "  --source-dir   folder containing q-list-01-01.mp3 and q-list-01-02.mp3",
    "  --dry-run      validate and print the plan without uploading",
    "  --overwrite    replace objects that already exist (default: refuse)",
    "",
    "Files must be MP3 and at most 5 MB.",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// env + client
// ---------------------------------------------------------------------------

async function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = await readFile(path.join(ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !env[match[1]]) {
        env[match[1]] = match[2].replace(/^["']|["']$/g, "").trim();
      }
    }
  } catch {
    /* no .env.local — rely on process.env */
  }
  return env;
}

function loadSupabase() {
  const require = createRequire(path.join(ROOT, "package.json"));
  return require("@supabase/supabase-js");
}

async function objectExists(storage, objectKey) {
  const directory = path.posix.dirname(objectKey);
  const baseName = path.posix.basename(objectKey);
  const { data, error } = await storage.from(AUDIO_BUCKET).list(directory, {
    limit: 100,
    search: baseName,
  });
  if (error) throw new Error(`Could not list ${AUDIO_BUCKET}: ${error.message}`);
  return (data ?? []).some((entry) => entry.name === baseName);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage());
    return 1;
  }

  if (args.help) {
    console.log(usage());
    return 0;
  }
  if (!args.sourceDir) {
    console.error("--source-dir is required.");
    console.error(usage());
    return 1;
  }

  const env = await loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = env.SUPABASE_SECRET_KEY;

  if (!url || !secret || PLACEHOLDER.test(url) || PLACEHOLDER.test(secret)) {
    console.error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and " +
        "SUPABASE_SECRET_KEY in .env.local (or the environment).",
    );
    return 2;
  }

  const sourceDir = path.resolve(ROOT, args.sourceDir);
  let directoryEntries;
  try {
    directoryEntries = await readdir(sourceDir, { withFileTypes: true });
  } catch {
    console.error(`Could not read source directory: ${args.sourceDir}`);
    return 1;
  }

  const fileNames = directoryEntries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);

  const { uploads, missing } = planUploads(fileNames);
  if (missing.length > 0) {
    console.error("Missing source file(s):");
    for (const object of missing) {
      console.error(`  ${object.questionId}.mp3  (${object.description})`);
    }
    console.error("Nothing was uploaded.");
    return 1;
  }

  // Validate everything before writing anything: a bad second file must not
  // leave the bucket half-populated.
  const prepared = [];
  for (const upload of uploads) {
    const filePath = path.join(sourceDir, upload.fileName);
    const info = await stat(filePath);
    const validation = validateAudioFile(upload.fileName, info.size);
    if (!validation.ok) {
      console.error(`${upload.fileName}: ${validation.reason}`);
      console.error("Nothing was uploaded.");
      return 1;
    }
    prepared.push({ ...upload, filePath, sizeBytes: info.size });
  }

  console.log(`bucket: ${AUDIO_BUCKET}`);
  for (const item of prepared) {
    console.log(`  ${item.fileName} -> ${item.objectKey} (${item.sizeBytes} bytes)`);
  }

  if (args.dryRun) {
    console.log("dry run: nothing uploaded.");
    return 0;
  }

  const { createClient } = loadSupabase();
  const admin = createClient(new URL(url).origin, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const storage = admin.storage;

  // Refuse to clobber existing audio unless explicitly asked. This check runs
  // before the first upload so a partial run cannot overwrite half the bucket.
  const existing = [];
  for (const item of prepared) {
    if (await objectExists(storage, item.objectKey)) existing.push(item);
  }
  if (existing.length > 0 && !args.overwrite) {
    console.error("These objects already exist:");
    for (const item of existing) console.error(`  ${item.objectKey}`);
    console.error("Re-run with --overwrite to replace them. Nothing was uploaded.");
    return 1;
  }

  for (const item of prepared) {
    const body = await readFile(item.filePath);
    const { error } = await storage.from(AUDIO_BUCKET).upload(item.objectKey, body, {
      contentType: "audio/mpeg",
      upsert: args.overwrite,
    });
    if (error) {
      console.error(`Upload failed for ${item.objectKey}: ${error.message}`);
      return 1;
    }
    console.log(`uploaded: ${item.objectKey}`);
  }

  console.log("done.");
  return 0;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
