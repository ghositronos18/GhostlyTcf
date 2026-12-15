import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { shouldUseLocalDataFallback } from "@/lib/env";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  PracticeCatalogFileSchema,
  SpeakingCatalogFileSchema,
  WritingCatalogFileSchema,
  type DashboardOverviewData,
  type PublicProductSummary,
  type PublicTestSummary,
} from "@/lib/content/schemas";

const FALLBACK_PRODUCTS: PublicProductSummary[] = [
  {
    code: "unique_bank_unlock",
    name: "Unique Questions — Lifetime Unlock",
    description:
      "Lifetime, once unlocked. Access the deduplicated, CEFR-filtered (A1–C2) Listening & Reading bank.",
    amountMinor: 8000,
    currency: "XAF",
    productType: "entitlement",
    quantity: null,
  },
  {
    code: "ai_token_pack_5",
    name: "AI Speaking Pack (5 Credits)",
    description:
      "Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits.",
    amountMinor: 2500,
    currency: "XAF",
    productType: "ai_credits",
    quantity: 5,
  },
  {
    code: "ai_token_pack_15",
    name: "AI Speaking Pack (15 Credits)",
    description:
      "Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits.",
    amountMinor: 6500,
    currency: "XAF",
    productType: "ai_credits",
    quantity: 15,
  },
];

async function readJsonFile(filename: string): Promise<unknown> {
  const filePath = path.join(process.cwd(), "data", filename);
  const raw = await readFile(filePath, "utf-8");
  return JSON.parse(raw) as unknown;
}

export async function readLocalCatalogSummaries() {
  const [listeningRaw, readingRaw, writingRaw, speakingRaw] = await Promise.all([
    readJsonFile("listening.json"),
    readJsonFile("reading.json"),
    readJsonFile("writing.json"),
    readJsonFile("speaking.json"),
  ]);

  const listening = PracticeCatalogFileSchema.parse(listeningRaw);
  const reading = PracticeCatalogFileSchema.parse(readingRaw);
  const writing = WritingCatalogFileSchema.parse(writingRaw);
  const speaking = SpeakingCatalogFileSchema.parse(speakingRaw);

  const listeningQuestions = listening.tests.reduce(
    (sum, t) => sum + t.questions.length,
    0,
  );
  const readingQuestions = reading.tests.reduce(
    (sum, t) => sum + t.questions.length,
    0,
  );

  const uniqueQuestions = [...listening.tests, ...reading.tests].reduce(
    (sum, t) => sum + t.questions.filter((q) => !q.isDuplicate).length,
    0,
  );

  // Project strictly safe public summaries (strip all answer keys, transcripts, model answers)
  const featuredTests: PublicTestSummary[] = [
    ...listening.tests,
    ...reading.tests,
  ].map((t) => ({
    id: t.id,
    module: t.module,
    title: t.title,
    testNumber: t.testNumber,
    questionCount: t.questions.length,
    isGuestEligible: t.isGuestEligible,
  }));

  return {
    contentVersion: listening.version,
    counts: {
      listeningTests: listening.tests.length,
      listeningQuestions,
      readingTests: reading.tests.length,
      readingQuestions,
      writingPrompts: writing.prompts.length,
      speakingPrompts: speaking.prompts.length,
      uniqueQuestions,
    },
    featuredTests,
  };
}

export async function getPublicOverviewCounts(): Promise<{
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  counts: DashboardOverviewData["counts"];
  products: PublicProductSummary[];
}> {
  if (shouldUseLocalDataFallback()) {
    const local = await readLocalCatalogSummaries();
    return {
      dataSource: "local_json_fallback",
      contentVersion: local.contentVersion,
      counts: local.counts,
      products: FALLBACK_PRODUCTS,
    };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    const local = await readLocalCatalogSummaries();
    return {
      dataSource: "local_json_fallback",
      contentVersion: local.contentVersion,
      counts: local.counts,
      products: FALLBACK_PRODUCTS,
    };
  }

  // Only content from a published version may reach the application. Draft
  // imports stay invisible until they are explicitly published.
  const [versionsRes, productsRes] = await Promise.all([
    admin.from("content_versions").select("version").eq("status", "published"),
    admin
      .from("products")
      .select("code, name, description, amount_minor, currency, product_type, quantity")
      .eq("is_active", true)
      .order("amount_minor", { ascending: true }),
  ]);

  const publishedVersions = (versionsRes.data ?? []).map((row) => row.version);

  if (versionsRes.error || publishedVersions.length === 0) {
    const local = await readLocalCatalogSummaries();
    return {
      dataSource: "local_json_fallback",
      contentVersion: local.contentVersion,
      counts: local.counts,
      products:
        productsRes.data && productsRes.data.length > 0
          ? productsRes.data.map((p) => ({
              code: p.code,
              name: p.name,
              description: p.description,
              amountMinor: p.amount_minor,
              currency: "XAF" as const,
              productType: p.product_type,
              quantity: p.quantity,
            }))
          : FALLBACK_PRODUCTS,
    };
  }

  const [testsRes, questionsRes, writingRes, speakingRes] = await Promise.all([
    admin.from("tests").select("id, module").in("content_version", publishedVersions),
    admin
      .from("questions")
      .select("id, module, is_duplicate")
      .in("content_version", publishedVersions),
    admin
      .from("writing_prompts")
      .select("id", { count: "exact", head: true })
      .in("content_version", publishedVersions),
    admin
      .from("speaking_prompts")
      .select("id", { count: "exact", head: true })
      .in("content_version", publishedVersions),
  ]);

  const tests = testsRes.data ?? [];
  const questions = questionsRes.data ?? [];

  if (tests.length === 0) {
    const local = await readLocalCatalogSummaries();
    return {
      dataSource: "local_json_fallback",
      contentVersion: local.contentVersion,
      counts: local.counts,
      products:
        productsRes.data && productsRes.data.length > 0
          ? productsRes.data.map((p) => ({
              code: p.code,
              name: p.name,
              description: p.description,
              amountMinor: p.amount_minor,
              currency: "XAF" as const,
              productType: p.product_type,
              quantity: p.quantity,
            }))
          : FALLBACK_PRODUCTS,
    };
  }

  return {
    dataSource: "supabase",
    contentVersion: "supabase-live",
    counts: {
      listeningTests: tests.filter((t) => t.module === "listening").length,
      listeningQuestions: questions.filter((q) => q.module === "listening").length,
      readingTests: tests.filter((t) => t.module === "reading").length,
      readingQuestions: questions.filter((q) => q.module === "reading").length,
      writingPrompts: writingRes.count ?? 0,
      speakingPrompts: speakingRes.count ?? 0,
      uniqueQuestions: questions.filter((q) => !q.is_duplicate).length,
    },
    products:
      productsRes.data && productsRes.data.length > 0
        ? productsRes.data.map((p) => ({
            code: p.code,
            name: p.name,
            description: p.description,
            amountMinor: p.amount_minor,
            currency: "XAF" as const,
            productType: p.product_type,
            quantity: p.quantity,
          }))
        : FALLBACK_PRODUCTS,
  };
}

export interface ModuleTestListing {
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  tests: PublicTestSummary[];
}

async function localModuleListing(
  module: "listening" | "reading",
): Promise<ModuleTestListing> {
  const local = await readLocalCatalogSummaries();
  return {
    dataSource: "local_json_fallback",
    contentVersion: local.contentVersion,
    tests: local.featuredTests.filter((test) => test.module === module),
  };
}

/**
 * Published-only listing for a single practice module.
 *
 * Mirrors the dashboard overview: the database is the source of truth when
 * configured, and the local `/data/*.json` catalog is used only when Supabase
 * is unavailable. Only public summaries are returned — never question text or
 * answer material.
 */
export async function getPublishedTestsForModule(
  module: "listening" | "reading",
): Promise<ModuleTestListing> {
  if (shouldUseLocalDataFallback()) return localModuleListing(module);

  const admin = createAdminSupabaseClient();
  if (!admin) return localModuleListing(module);

  const { data: versionRows, error: versionError } = await admin
    .from("content_versions")
    .select("version")
    .eq("status", "published");

  const publishedVersions = (versionRows ?? []).map((row) => row.version);
  if (versionError || publishedVersions.length === 0) {
    return localModuleListing(module);
  }

  const { data: testRows, error: testError } = await admin
    .from("tests")
    .select("id, module, title, test_number, question_count, is_guest_eligible")
    .eq("module", module)
    .in("content_version", publishedVersions)
    .order("test_number", { ascending: true });

  if (testError || !testRows || testRows.length === 0) {
    return localModuleListing(module);
  }

  return {
    dataSource: "supabase",
    contentVersion: "supabase-live",
    tests: testRows.map((test) => ({
      id: test.id,
      module: test.module,
      title: test.title,
      testNumber: test.test_number,
      questionCount: test.question_count,
      isGuestEligible: test.is_guest_eligible,
    })),
  };
}

export async function getDashboardOverviewData(params: {
  userId?: string | null;
  userEmail?: string | null;
}): Promise<DashboardOverviewData> {
  if (shouldUseLocalDataFallback()) {
    const local = await readLocalCatalogSummaries();
    return {
      dataSource: "local_json_fallback",
      contentVersion: local.contentVersion,
      counts: local.counts,
      userSummary: {
        email: params.userEmail ?? "local-preview@ghostlytcf.dev",
        aiCreditBalance: 0,
        nextExpiry: null,
        activeBatches: [],
        hasUniqueUnlock: false,
        completedAttempts: 0,
        bookmarkCount: 0,
      },
      featuredTests: local.featuredTests,
      products: FALLBACK_PRODUCTS,
    };
  }

  const admin = createAdminSupabaseClient();
  const overview = await getPublicOverviewCounts();

  let featuredTests: PublicTestSummary[] = [];
  let aiCreditBalance = 0;
  let nextExpiry: string | null = null;
  let activeBatches: DashboardOverviewData["userSummary"]["activeBatches"] = [];
  let hasUniqueUnlock = false;
  let completedAttempts = 0;
  let bookmarkCount = 0;

  if (admin) {
    const versionsRes = await admin
      .from("content_versions")
      .select("version")
      .eq("status", "published");
    const publishedVersions = (versionsRes.data ?? []).map((row) => row.version);

    if (publishedVersions.length > 0) {
      const testsRes = await admin
        .from("tests")
        .select("id, module, title, test_number, question_count, is_guest_eligible")
        .in("content_version", publishedVersions)
        .order("test_number", { ascending: true })
        .limit(12);

      featuredTests = (testsRes.data ?? []).map((t) => ({
        id: t.id,
        module: t.module,
        title: t.title,
        testNumber: t.test_number,
        questionCount: t.question_count,
        isGuestEligible: t.is_guest_eligible,
      }));
    }

    if (params.userId) {
      const nowIso = new Date().toISOString();
      const [profileRes, batchesRes, attemptsRes, bookmarksRes] =
        await Promise.all([
          admin
            .from("profiles")
            .select("speaking_credits_cached, has_unique_bank")
            .eq("id", params.userId)
            .maybeSingle(),
          admin
            .from("credit_batches")
            .select("id, credits_remaining, expires_at")
            .eq("user_id", params.userId)
            .eq("status", "active")
            .gt("expires_at", nowIso)
            .gt("credits_remaining", 0)
            .order("expires_at", { ascending: true }),
          admin
            .from("test_attempts")
            .select("id", { count: "exact", head: true })
            .eq("user_id", params.userId)
            .eq("status", "completed"),
          admin
            .from("bookmarks")
            .select("id", { count: "exact", head: true })
            .eq("user_id", params.userId),
        ]);

      activeBatches = (batchesRes.data ?? []).map((b) => ({
        id: String(b.id),
        creditsRemaining: Number(b.credits_remaining ?? 0),
        expiresAt: String(b.expires_at),
      }));
      nextExpiry = activeBatches[0]?.expiresAt ?? null;
      aiCreditBalance = profileRes.data?.speaking_credits_cached ?? 0;
      hasUniqueUnlock = Boolean(profileRes.data?.has_unique_bank);
      completedAttempts = attemptsRes.count ?? 0;
      bookmarkCount = bookmarksRes.count ?? 0;
    }
  }

  if (featuredTests.length === 0) {
    const local = await readLocalCatalogSummaries();
    featuredTests = local.featuredTests;
  }

  return {
    dataSource: overview.dataSource,
    contentVersion: overview.contentVersion,
    counts: overview.counts,
    userSummary: {
      email: params.userEmail ?? null,
      aiCreditBalance,
      nextExpiry,
      activeBatches,
      hasUniqueUnlock,
      completedAttempts,
      bookmarkCount,
    },
    featuredTests,
    products: overview.products,
  };
}
