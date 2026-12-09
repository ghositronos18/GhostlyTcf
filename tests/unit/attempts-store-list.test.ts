import { describe, expect, it } from "vitest";
import {
  buildTest,
  createInMemoryAttemptStore,
} from "../support/in-memory-attempt-store";

/**
 * `AttemptStore.listAttempts` is what the progress loader pages through.
 * The in-memory double must mirror the Supabase adapter's contract:
 * user-scoped, newest `updated_at` first, stable id tiebreak, exact total.
 */

async function seed(store: ReturnType<typeof createInMemoryAttemptStore>) {
  const first = await store.createAttempt({
    userId: "user-1",
    module: "listening",
    testId: "ls-test-01",
    contentVersion: "2026.12.07-starter",
    totalQuestions: 10,
  });
  const second = await store.createAttempt({
    userId: "user-1",
    module: "reading",
    testId: "rd-test-01",
    contentVersion: "2026.12.07-starter",
    totalQuestions: 10,
  });
  const third = await store.createAttempt({
    userId: "user-1",
    module: "listening",
    testId: "ls-test-02",
    contentVersion: "2026.12.07-starter",
    totalQuestions: 10,
  });
  const other = await store.createAttempt({
    userId: "user-2",
    module: "reading",
    testId: "rd-test-01",
    contentVersion: "2026.12.07-starter",
    totalQuestions: 10,
  });

  // Deterministic timestamps: third > second > first.
  store.attempts.get(first.id)!.updatedAt = "2026-12-07T10:00:00.000Z";
  store.attempts.get(second.id)!.updatedAt = "2026-12-08T10:00:00.000Z";
  store.attempts.get(third.id)!.updatedAt = "2026-12-09T10:00:00.000Z";
  store.attempts.get(other.id)!.updatedAt = "2026-12-10T10:00:00.000Z";

  return { first, second, third, other };
}

describe("AttemptStore.listAttempts (in-memory)", () => {
  it("returns the user's newest attempts first and excludes other users", async () => {
    const store = createInMemoryAttemptStore(buildTest());
    const { first, second, third } = await seed(store);

    const page = await store.listAttempts("user-1", { limit: 10, offset: 0 });

    expect(page.total).toBe(3);
    expect(page.attempts.map((attempt) => attempt.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
  });

  it("honors limit and offset while keeping the full total", async () => {
    const store = createInMemoryAttemptStore(buildTest());
    const { first, second, third } = await seed(store);

    const firstPage = await store.listAttempts("user-1", {
      limit: 2,
      offset: 0,
    });
    expect(firstPage.attempts.map((attempt) => attempt.id)).toEqual([
      third.id,
      second.id,
    ]);
    expect(firstPage.total).toBe(3);

    const secondPage = await store.listAttempts("user-1", {
      limit: 2,
      offset: 2,
    });
    expect(secondPage.attempts.map((attempt) => attempt.id)).toEqual([first.id]);
    expect(secondPage.total).toBe(3);
  });

  it("returns an empty page past the end", async () => {
    const store = createInMemoryAttemptStore(buildTest());
    await seed(store);

    const page = await store.listAttempts("user-1", { limit: 10, offset: 50 });

    expect(page.attempts).toEqual([]);
    expect(page.total).toBe(3);
  });

  it("returns a clone, so callers cannot mutate stored rows", async () => {
    const store = createInMemoryAttemptStore(buildTest());
    await seed(store);

    const page = await store.listAttempts("user-1", { limit: 1, offset: 0 });
    page.attempts[0]!.score = 999;

    const fresh = await store.listAttempts("user-1", { limit: 1, offset: 0 });
    expect(fresh.attempts[0]!.score).toBe(0);
  });
});
