#!/usr/bin/env tsx
/**
 * Validate the authored content catalogue without touching the database.
 *
 *   npm run validate:content
 *   npm run validate:content -- --json
 *
 * Exit codes: 0 = no errors (warnings allowed), 1 = errors.
 *
 * This command reads `data/*.json` only. It never prints credentials.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  formatValidationSummary,
  validateContentFiles,
  type RawContentInput,
} from "../src/lib/content/validate";

const DATA_FILES = {
  listening: "listening.json",
  reading: "reading.json",
  writing: "writing.json",
  speaking: "speaking.json",
} as const;

async function readJson(filename: string): Promise<unknown> {
  const filePath = path.join(process.cwd(), "data", filename);
  const raw = await readFile(filePath, "utf-8");
  return JSON.parse(raw) as unknown;
}

async function main(): Promise<number> {
  const jsonMode = process.argv.includes("--json");

  let input: RawContentInput;
  try {
    input = {
      listening: await readJson(DATA_FILES.listening),
      reading: await readJson(DATA_FILES.reading),
      writing: await readJson(DATA_FILES.writing),
      speaking: await readJson(DATA_FILES.speaking),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (jsonMode) {
      console.log(JSON.stringify({ ok: false, errors: [{ code: "READ_FAILED", message }] }, null, 2));
    } else {
      console.error(`Could not read content files: ${message}`);
    }
    return 1;
  }

  const result = validateContentFiles(input);

  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          stats: result.stats,
          errors: result.errors,
          warnings: result.warnings,
        },
        null,
        2,
      ),
    );
    return result.ok ? 0 : 1;
  }

  console.log(`Content validation — ${formatValidationSummary(result)}`);
  console.log("");

  if (result.warnings.length > 0) {
    console.log(`Warnings (${result.warnings.length}):`);
    for (const warning of result.warnings) {
      console.log(`  ! ${warning.code} — ${warning.path}`);
      console.log(`    ${warning.message}`);
    }
    console.log("");
  }

  if (result.errors.length > 0) {
    console.log(`Errors (${result.errors.length}):`);
    for (const error of result.errors) {
      console.log(`  x ${error.code} — ${error.path}`);
      console.log(`    ${error.message}`);
    }
    console.log("");
    console.log("Validation FAILED.");
    return 1;
  }

  console.log("Validation passed.");
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
