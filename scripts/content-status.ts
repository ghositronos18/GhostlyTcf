#!/usr/bin/env tsx
/**
 * Read-only status of the content catalogue in Supabase.
 *
 *   npm run content:status
 *
 * Prints every `content_versions` row (version, status, checksum prefix,
 * published_at) plus per-table row counts, then evaluates the same dashboard
 * loader the UI uses. Only aggregates are printed — never row payloads,
 * credentials, or connection strings.
 *
 * The loader is a `server-only` module, so the npm script runs Node with the
 * `react-server` export condition.
 *
 * Exit codes: 0 = success, 2 = not configured.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  getPublicSupabaseConfig,
  isSupabaseAdminConfigured,
} from "../src/lib/env";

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

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const CONTENT_TABLES = [
  "tests",
  "questions",
  "writing_prompts",
  "speaking_prompts",
] as const;

async function main(): Promise<number> {
  await loadDotEnv();

  if (!isSupabaseAdminConfigured()) {
    console.error(
      "Supabase is not configured for admin reads. Set NEXT_PUBLIC_SUPABASE_URL, " +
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

  const versionsRes = await admin
    .from("content_versions")
    .select("version, status, checksum_sha256, published_at")
    .order("created_at", { ascending: true });
  if (versionsRes.error) {
    fail(
      `Could not read content_versions: ${versionsRes.error.code ?? ""} ${versionsRes.error.message}`,
    );
  }

  const versions = versionsRes.data ?? [];
  const publishedVersions = versions
    .filter((row) => row.status === "published")
    .map((row) => row.version);

  console.log(`content_versions: ${versions.length}`);
  for (const row of versions) {
    console.log(
      `  ${String(row.status).padEnd(9)} ${row.version}  ` +
        `checksum ${row.checksum_sha256.slice(0, 12)}…  ` +
        `published_at ${row.published_at ?? "—"}`,
    );
  }
  console.log(`published versions: ${publishedVersions.length}`);

  for (const table of CONTENT_TABLES) {
    const res = await admin.from(table).select("content_version");
    if (res.error) {
      fail(`Could not read ${table}: ${res.error.code ?? ""} ${res.error.message}`);
    }
    const rows = res.data ?? [];
    const perVersion = new Map<string, number>();
    for (const row of rows) {
      perVersion.set(row.content_version, (perVersion.get(row.content_version) ?? 0) + 1);
    }
    const detail = [...perVersion.entries()]
      .map(([version, count]) => `${version}=${count}`)
      .join(", ");
    const publishedCount = rows.filter((row) =>
      publishedVersions.includes(row.content_version),
    ).length;
    console.log(
      `  ${table}: ${rows.length}${detail ? ` (${detail})` : ""} · published=${publishedCount}`,
    );
  }

  // Evaluate the real loader the dashboard renders from.
  try {
    const loader = await import("../src/lib/content/loader");
    const overview = await loader.getDashboardOverviewData({
      userId: null,
      userEmail: null,
    });
    console.log("dashboard loader (userId=null):");
    console.log(`  dataSource: ${overview.dataSource}`);
    console.log(`  contentVersion: ${overview.contentVersion}`);
    console.log(`  counts: ${JSON.stringify(overview.counts)}`);
    console.log(`  featuredTests: ${overview.featuredTests.length}`);
  } catch (error) {
    console.log(
      `loader check skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
