#!/usr/bin/env tsx
/**
 * Import the authored content catalogue into Supabase.
 *
 *   npm run import:content -- --apply      # upsert as draft
 *   npm run import:content -- --publish    # upsert as published
 *   npm run import:content -- --dry-run    # validate + plan, write nothing
 *   npm run import:content                 # plan only, write nothing
 *
 * Safety rules:
 *  - Content is validated and planned before any database call.
 *  - A published version is never rewritten with different content; bump the
 *    version in `data/*.json` instead.
 *  - The plan (which contains answer keys) is never logged.
 *  - No credentials, connection strings, or row payloads are printed.
 *
 * Exit codes: 0 = success, 1 = validation/import failure, 2 = not configured.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  getPublicSupabaseConfig,
  isSupabaseAdminConfigured,
} from "../src/lib/env";
import { buildImportPlan, summarizeImportPlan } from "../src/lib/content/import-plan";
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

async function loadDotEnv(): Promise<void> {
  try {
    const raw = await readFile(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      const key = match?.[1];
      const value = match?.[2];
      if (key && value !== undefined && !process.env[key]) {
        process.env[key] = value.replace(/^["']|["']$/g, "").trim();
      }
    }
  } catch {
    /* no .env.local — rely on the ambient environment */
  }
}

async function readJson(filename: string): Promise<unknown> {
  const raw = await readFile(path.join(process.cwd(), "data", filename), "utf-8");
  return JSON.parse(raw) as unknown;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main(): Promise<number> {
  const dryRun = process.argv.includes("--dry-run");
  const publish = process.argv.includes("--publish");
  const apply = process.argv.includes("--apply") || publish;

  const input: RawContentInput = {
    listening: await readJson(DATA_FILES.listening),
    reading: await readJson(DATA_FILES.reading),
    writing: await readJson(DATA_FILES.writing),
    speaking: await readJson(DATA_FILES.speaking),
  };

  const validation = validateContentFiles(input);
  if (validation.warnings.length > 0) {
    console.log(`Warnings: ${validation.warnings.length}`);
    for (const warning of validation.warnings) {
      console.log(`  ! ${warning.code} — ${warning.path}`);
    }
  }
  if (!validation.ok) {
    console.error(`Validation failed with ${validation.errors.length} error(s):`);
    for (const error of validation.errors) {
      console.error(`  x ${error.code} — ${error.path}: ${error.message}`);
    }
    return 1;
  }

  let plan = buildImportPlan(input, { status: publish ? "published" : "draft" });
  console.log(`Content validation — ${formatValidationSummary(validation)}`);
  console.log(`Import plan — ${summarizeImportPlan(plan)}`);

  if (dryRun) {
    console.log("Dry run: no rows written.");
    return 0;
  }

  if (!apply) {
    console.log(
      "No rows written. Re-run with --apply to import as draft, " +
        "or with --publish to import as published.",
    );
    return 0;
  }

  await loadDotEnv();
  if (!isSupabaseAdminConfigured()) {
    console.error(
      "Supabase is not configured for admin writes. Set NEXT_PUBLIC_SUPABASE_URL, " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY in .env.local.",
    );
    return 2;
  }
  const config = getPublicSupabaseConfig();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !secretKey) {
    console.error("Supabase admin configuration is incomplete.");
    return 2;
  }

  const admin = createClient(config.url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const existing = await admin
    .from("content_versions")
    .select("status, checksum_sha256")
    .eq("version", plan.contentVersion.version)
    .maybeSingle();
  if (existing.error) {
    fail(`Could not read content_versions: ${existing.error.code ?? ""} ${existing.error.message}`);
  }

  let skipVersionUpsert = false;

  if (existing.data) {
    if (existing.data.status === "archived") {
      fail(`Version ${plan.contentVersion.version} is archived and cannot be re-imported.`);
    }
    if (existing.data.status === "published") {
      if (existing.data.checksum_sha256 !== plan.checksum) {
        fail(
          `Version ${plan.contentVersion.version} is already published with different content. ` +
            "Bump the version in data/*.json instead of rewriting published content.",
        );
      }
      // Identical checksum: keep the published row (and its published_at) as-is.
      plan = { ...plan, status: "published" };
      skipVersionUpsert = true;
    }
  }

  // 1. Content version (parent for every other row).
  if (!skipVersionUpsert) {
    const versionWrite = await admin
      .from("content_versions")
      .upsert(plan.contentVersion, { onConflict: "version" });
    if (versionWrite.error) {
      fail(`Failed to upsert content version: ${versionWrite.error.code ?? ""} ${versionWrite.error.message}`);
    }
  }

  // 2. Tests.
  if (plan.tests.length > 0) {
    const testsWrite = await admin.from("tests").upsert(plan.tests, { onConflict: "id" });
    if (testsWrite.error) {
      fail(`Failed to upsert tests: ${testsWrite.error.code ?? ""} ${testsWrite.error.message}`);
    }
  }

  // 3. Questions — canonical rows first, duplicates last (non-deferrable self-FK).
  if (plan.questions.length > 0) {
    const questionsWrite = await admin
      .from("questions")
      .upsert(plan.questions, { onConflict: "id" });
    if (questionsWrite.error) {
      fail(`Failed to upsert questions: ${questionsWrite.error.code ?? ""} ${questionsWrite.error.message}`);
    }
  }

  // 4. Prompt catalogues.
  if (plan.writingPrompts.length > 0) {
    const writingWrite = await admin
      .from("writing_prompts")
      .upsert(plan.writingPrompts, { onConflict: "id" });
    if (writingWrite.error) {
      fail(`Failed to upsert writing prompts: ${writingWrite.error.code ?? ""} ${writingWrite.error.message}`);
    }
  }
  if (plan.speakingPrompts.length > 0) {
    const speakingWrite = await admin
      .from("speaking_prompts")
      .upsert(plan.speakingPrompts, { onConflict: "id" });
    if (speakingWrite.error) {
      fail(`Failed to upsert speaking prompts: ${speakingWrite.error.code ?? ""} ${speakingWrite.error.message}`);
    }
  }

  console.log(
    `Imported ${plan.contentVersion.version} as ${plan.status}: ` +
      `${plan.tests.length} test(s), ${plan.questions.length} question(s), ` +
      `${plan.writingPrompts.length} writing prompt(s), ${plan.speakingPrompts.length} speaking prompt(s).`,
  );
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
