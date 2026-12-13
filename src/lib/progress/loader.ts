import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";
import type { AttemptRecord } from "@/lib/attempts/store";
import { getPublishedVersionKeys } from "@/lib/content/published";
import { BOOKMARK_ITEM_TYPE } from "@/lib/writing/schemas";
import {
  aggregateModuleProgress,
  emptyWritingProgress,
  isAttemptModule,
  toRecentAttempt,
} from "./aggregate";
import type {
  AttemptHistoryPage,
  ProgressSummary,
} from "./types";

/**
 * Server-only progress reads for the dashboard and attempt history.
 *
 * This deliberately does NOT extend `getDashboardOverviewData()`: that loader
 * already runs twice per dashboard request (layout + page), and attempt data is
 * per-user paginated content, not catalog summary.
 *
 * Every query is filtered by the authenticated `userId` and runs with the
 * service-role client (attempt tables are not client-readable). Failures
 * degrade to an empty result so the dashboard still renders.
 */

const SUMMARY_WINDOW = 100;
const RECENT_LIMIT = 5;
export const HISTORY_PAGE_SIZE = 10;

export function emptyProgressSummary(): ProgressSummary {
  return {
    dataSource: "unavailable",
    modules: {
      listening: aggregateModuleProgress("listening", []),
      reading: aggregateModuleProgress("reading", []),
      writing: emptyWritingProgress(),
    },
    recentAttempts: [],
    totals: { completedAttempts: 0, bookmarks: 0 },
  };
}

function emptyHistory(page: number): AttemptHistoryPage {
  return {
    dataSource: "unavailable",
    attempts: [],
    page,
    pageSize: HISTORY_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  };
}

export function clampHistoryPage(value: number): number {
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.floor(value);
}

async function loadTitles(
  admin: SupabaseClient,
  attempts: readonly AttemptRecord[],
): Promise<Map<string, string>> {
  const ids = [...new Set(attempts.map((attempt) => attempt.testId))];
  if (ids.length === 0) return new Map();

  // `test_attempts.test_id` has no FK, so titles need a second lookup. IDs are
  // globally unique and the admin client bypasses content RLS, which keeps the
  // label readable even after a version is retired.
  const { data, error } = await admin
    .from("tests")
    .select("id, title")
    .in("id", ids);

  if (error) return new Map();

  return new Map(
    (data ?? [])
      .filter(
        (row): row is { id: string; title: string } =>
          typeof row.id === "string" && typeof row.title === "string",
      )
      .map((row) => [row.id, row.title]),
  );
}

async function countWritingPrompts(
  admin: SupabaseClient,
  publishedVersions: readonly string[],
): Promise<number> {
  if (publishedVersions.length === 0) return 0;

  const { count, error } = await admin
    .from("writing_prompts")
    .select("id", { count: "exact", head: true })
    .in("content_version", publishedVersions);

  if (error) return 0;
  return count ?? 0;
}

/**
 * Distinct prompts the user has submitted an attempt for, restricted to
 * currently published content versions.
 *
 * PostgREST `count: "exact"` counts rows, not distinct values, so the prompt
 * ids come back and are deduplicated here. Filtering by `content_version` keeps
 * the count aligned with `countWritingPrompts` (retired versions are not
 * counted). The row volume per learner is tiny (one or two attempts per
 * prompt), and a failure degrades to `0` rather than breaking the dashboard.
 */
async function countSubmittedWritingPrompts(
  admin: SupabaseClient,
  userId: string,
  publishedVersions: readonly string[],
): Promise<number> {
  if (publishedVersions.length === 0) return 0;

  const { data, error } = await admin
    .from("writing_attempts")
    .select("prompt_id")
    .eq("user_id", userId)
    .eq("status", "submitted")
    .in("content_version", publishedVersions);

  if (error) return 0;

  const submitted = new Set(
    (data ?? [])
      .map((row) => row.prompt_id)
      .filter((promptId): promptId is string => typeof promptId === "string"),
  );
  return submitted.size;
}

export async function getProgressSummary(
  userId: string | null,
): Promise<ProgressSummary> {
  if (!userId) return emptyProgressSummary();

  const admin = createAdminSupabaseClient();
  if (!admin) return emptyProgressSummary();

  try {
    const publishedVersions = (await getPublishedVersionKeys(admin)) ?? [];
    const publishedSet = new Set(publishedVersions);
    const store = createSupabaseAttemptStore(admin);

    const [
      page,
      bookmarkRes,
      writingPromptCount,
      submittedWritingCount,
      completedRes,
    ] = await Promise.all([
      store.listAttempts(userId, { limit: SUMMARY_WINDOW, offset: 0 }),
      admin
        .from("bookmarks")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("item_type", BOOKMARK_ITEM_TYPE),
      countWritingPrompts(admin, publishedVersions),
      countSubmittedWritingPrompts(admin, userId, publishedVersions),
      admin
        .from("test_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "completed"),
    ]);

    const attempts = page.attempts.filter((attempt) =>
      isAttemptModule(attempt.module),
    );
    const titleById = await loadTitles(admin, attempts);

    return {
      dataSource: "supabase",
      modules: {
        listening: aggregateModuleProgress("listening", attempts),
        reading: aggregateModuleProgress("reading", attempts),
        writing: {
          module: "writing",
          bookmarkedPrompts: bookmarkRes.count ?? 0,
          submittedPrompts: submittedWritingCount,
          totalPrompts: writingPromptCount,
        },
      },
      recentAttempts: attempts
        .slice(0, RECENT_LIMIT)
        .map((attempt) =>
          toRecentAttempt(attempt, { titleById, publishedVersions: publishedSet }),
        ),
      totals: {
        completedAttempts: completedRes.count ?? 0,
        bookmarks: bookmarkRes.count ?? 0,
      },
    };
  } catch {
    return emptyProgressSummary();
  }
}

export async function getAttemptHistory(
  userId: string | null,
  pageParam: number,
): Promise<AttemptHistoryPage> {
  const requestedPage = clampHistoryPage(pageParam);
  if (!userId) return emptyHistory(requestedPage);

  const admin = createAdminSupabaseClient();
  if (!admin) return emptyHistory(requestedPage);

  try {
    const publishedSet = new Set(
      (await getPublishedVersionKeys(admin)) ?? [],
    );
    const store = createSupabaseAttemptStore(admin);

    // Count first, then clamp. PostgREST rejects a range that starts past the
    // last row (PGRST103), so asking for page 999 directly would surface as a
    // storage error and wrongly render the "unavailable" state.
    const { count, error: countError } = await admin
      .from("test_attempts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);

    if (countError) throw countError;

    const total = count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
    const page = Math.min(requestedPage, totalPages);

    const result = await store.listAttempts(userId, {
      limit: HISTORY_PAGE_SIZE,
      offset: (page - 1) * HISTORY_PAGE_SIZE,
    });

    const attempts = result.attempts.filter((attempt) =>
      isAttemptModule(attempt.module),
    );
    const titleById = await loadTitles(admin, attempts);

    return {
      dataSource: "supabase",
      attempts: attempts.map((attempt) =>
        toRecentAttempt(attempt, { titleById, publishedVersions: publishedSet }),
      ),
      page,
      pageSize: HISTORY_PAGE_SIZE,
      total,
      totalPages,
    };
  } catch {
    return emptyHistory(requestedPage);
  }
}
