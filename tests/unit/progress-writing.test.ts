import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  createAdminSupabaseClient: vi.fn(),
  createSupabaseAttemptStore: vi.fn(),
  getPublishedVersionKeys: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: hoisted.createAdminSupabaseClient,
}));

vi.mock("@/lib/attempts/supabase-store", () => ({
  createSupabaseAttemptStore: hoisted.createSupabaseAttemptStore,
}));

vi.mock("@/lib/content/published", () => ({
  getPublishedVersionKeys: hoisted.getPublishedVersionKeys,
}));

import { getProgressSummary } from "@/lib/progress/loader";

interface Thenable {
  select(
    columns: string,
    options?: { count?: string; head?: boolean },
  ): Thenable;
  eq(column: string, value: unknown): Thenable;
  in(column: string, values: readonly unknown[]): Thenable;
  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

function resultFor(table: string): unknown {
  switch (table) {
    case "bookmarks":
      return { count: 2, error: null };
    case "writing_prompts":
      return { count: 3, error: null };
    case "writing_attempts":
      return {
        data: [
          { prompt_id: "wr-t1-sample-01" },
          { prompt_id: "wr-t1-sample-01" },
          { prompt_id: "wr-t2-sample-01" },
        ],
        error: null,
      };
    case "test_attempts":
      return { count: 1, error: null };
    case "tests":
      return { data: [], error: null };
    default:
      return { data: [], error: null, count: 0 };
  }
}

function createAdminMock() {
  return {
    from(table: string): Thenable {
      const builder: Thenable = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        then: (onfulfilled, onrejected) =>
          Promise.resolve(resultFor(table)).then(onfulfilled, onrejected),
      };
      return builder;
    },
  };
}

beforeEach(() => {
  hoisted.getPublishedVersionKeys.mockReset();
  hoisted.getPublishedVersionKeys.mockResolvedValue(["2026.12.07-starter"]);
  hoisted.createAdminSupabaseClient.mockReset();
  hoisted.createAdminSupabaseClient.mockReturnValue(createAdminMock());
  hoisted.createSupabaseAttemptStore.mockReset();
  hoisted.createSupabaseAttemptStore.mockReturnValue({
    listAttempts: async () => ({ attempts: [], total: 0 }),
  });
});

describe("getProgressSummary writing progress", () => {
  it("counts distinct submitted prompts without breaking MCQ progress", async () => {
    const summary = await getProgressSummary(
      "00000000-0000-4000-8000-000000000001",
    );

    expect(summary.modules.writing).toEqual({
      module: "writing",
      bookmarkedPrompts: 2,
      submittedPrompts: 2,
      totalPrompts: 3,
    });
    // MCQ aggregates still render from the (empty) attempt list.
    expect(summary.modules.listening.completedAttempts).toBe(0);
    expect(summary.modules.reading.completedAttempts).toBe(0);
    expect(summary.totals.completedAttempts).toBe(1);
  });

  it("degrades to empty writing progress without a user", async () => {
    const summary = await getProgressSummary(null);

    expect(summary.modules.writing.submittedPrompts).toBe(0);
    expect(summary.modules.writing.totalPrompts).toBe(0);
    expect(summary.dataSource).toBe("unavailable");
  });
});
