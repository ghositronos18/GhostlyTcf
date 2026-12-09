import { describe, expect, it } from "vitest";
import type { CefrLevel, ExamModule } from "@/lib/content/authoring";
import type { AttemptRecord } from "@/lib/attempts/store";
import {
  accuracyOf,
  aggregateModuleProgress,
  isAttemptModule,
  resolveAttemptCefr,
  toRecentAttempt,
} from "@/lib/progress/aggregate";

interface RecordOptions {
  id?: string;
  module?: ExamModule;
  status?: "in_progress" | "completed";
  score?: number;
  totalQuestions?: number;
  cefrEstimate?: CefrLevel | null;
  completedAt?: string | null;
  updatedAt?: string;
  testId?: string;
  contentVersion?: string;
}

function record(options: RecordOptions = {}): AttemptRecord {
  const status = options.status ?? "completed";
  const updatedAt = options.updatedAt ?? "2026-12-09T10:00:00.000Z";

  return {
    id: options.id ?? `attempt-${Math.random().toString(36).slice(2)}`,
    userId: "user-1",
    module: options.module ?? "listening",
    testId: options.testId ?? "ls-test-01",
    contentVersion: options.contentVersion ?? "2026.12.07-starter",
    status,
    score: options.score ?? 0,
    totalQuestions: options.totalQuestions ?? 10,
    cefrEstimate: options.cefrEstimate ?? null,
    answers: {},
    completedAt:
      options.completedAt !== undefined
        ? options.completedAt
        : status === "completed"
          ? updatedAt
          : null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt,
  };
}

describe("accuracyOf", () => {
  it("returns a clamped ratio", () => {
    expect(accuracyOf(8, 10)).toBeCloseTo(0.8);
    expect(accuracyOf(0, 10)).toBe(0);
    expect(accuracyOf(10, 10)).toBe(1);
  });

  it("returns null when the total is not usable", () => {
    expect(accuracyOf(0, 0)).toBeNull();
    expect(accuracyOf(3, -1)).toBeNull();
    expect(accuracyOf(Number.NaN, 10)).toBeNull();
  });
});

describe("resolveAttemptCefr", () => {
  it("prefers the stored estimate", () => {
    expect(resolveAttemptCefr(record({ score: 10, totalQuestions: 10 }))).toBe(
      "C2",
    );
    expect(
      resolveAttemptCefr(
        record({ score: 10, totalQuestions: 10, cefrEstimate: "B1" }),
      ),
    ).toBe("B1");
  });

  it("never estimates for in-progress attempts", () => {
    expect(
      resolveAttemptCefr(
        record({ status: "in_progress", score: 5, totalQuestions: 10 }),
      ),
    ).toBeNull();
  });
});

describe("aggregateModuleProgress", () => {
  it("returns null metrics when there is no completed attempt", () => {
    const progress = aggregateModuleProgress("listening", [
      record({ status: "in_progress", updatedAt: "2026-12-09T10:00:00.000Z" }),
    ]);

    expect(progress.completedAttempts).toBe(0);
    expect(progress.averageAccuracy).toBeNull();
    expect(progress.bestAccuracy).toBeNull();
    expect(progress.latestCefr).toBeNull();
    expect(progress.bestCefr).toBeNull();
    expect(progress.latestCompletedAt).toBeNull();
  });

  it("ignores in-progress rows and other modules", () => {
    const progress = aggregateModuleProgress("listening", [
      record({ score: 8, totalQuestions: 10, updatedAt: "2026-12-08T10:00:00.000Z" }),
      record({
        status: "in_progress",
        score: 0,
        totalQuestions: 10,
        updatedAt: "2026-12-09T10:00:00.000Z",
      }),
      record({
        module: "reading",
        score: 10,
        totalQuestions: 10,
        updatedAt: "2026-12-09T11:00:00.000Z",
      }),
    ]);

    expect(progress.completedAttempts).toBe(1);
    expect(progress.averageAccuracy).toBeCloseTo(0.8);
    expect(progress.bestAccuracy).toBeCloseTo(0.8);
  });

  it("averages and ranks across completed attempts, newest completion last", () => {
    const progress = aggregateModuleProgress("reading", [
      record({
        module: "reading",
        score: 9,
        totalQuestions: 10,
        cefrEstimate: "C1",
        completedAt: "2026-12-09T12:00:00.000Z",
        updatedAt: "2026-12-09T12:00:00.000Z",
      }),
      record({
        module: "reading",
        score: 6,
        totalQuestions: 10,
        cefrEstimate: "B1",
        completedAt: "2026-12-07T12:00:00.000Z",
        updatedAt: "2026-12-07T12:00:00.000Z",
      }),
      record({
        module: "reading",
        score: 5,
        totalQuestions: 10,
        cefrEstimate: "A2",
        completedAt: "2026-12-08T12:00:00.000Z",
        updatedAt: "2026-12-08T12:00:00.000Z",
      }),
    ]);

    expect(progress.completedAttempts).toBe(3);
    expect(progress.averageAccuracy).toBeCloseTo(20 / 30);
    expect(progress.bestAccuracy).toBeCloseTo(0.9);
    expect(progress.bestCefr).toBe("C1");
    expect(progress.latestCefr).toBe("C1");
    expect(progress.latestCompletedAt).toBe("2026-12-09T12:00:00.000Z");
  });

  it("skips rows whose total is not usable", () => {
    const progress = aggregateModuleProgress("listening", [
      record({ score: 5, totalQuestions: 0 }),
      record({ score: 4, totalQuestions: 10 }),
    ]);

    expect(progress.completedAttempts).toBe(1);
    expect(progress.averageAccuracy).toBeCloseTo(0.4);
    expect(progress.bestAccuracy).toBeCloseTo(0.4);
  });
});

describe("toRecentAttempt", () => {
  const published = new Set(["2026.12.07-starter"]);

  it("resolves the title and marks published content reviewable", () => {
    const attempt = toRecentAttempt(record({ score: 8 }), {
      titleById: new Map([["ls-test-01", "Listening practice 1"]]),
      publishedVersions: published,
    });

    expect(attempt.testTitle).toBe("Listening practice 1");
    expect(attempt.reviewable).toBe(true);
    expect(attempt.accuracy).toBeCloseTo(0.8);
    expect(attempt.status).toBe("completed");
  });

  it("falls back to a generic title when the test row is gone", () => {
    const attempt = toRecentAttempt(record({ module: "reading", testId: "gone" }), {
      titleById: new Map(),
      publishedVersions: published,
    });

    expect(attempt.testTitle).toBe("Reading practice test");
  });

  it("marks retired content unreviewable and keeps the stored score", () => {
    const attempt = toRecentAttempt(
      record({ contentVersion: "2026.01.01-old", score: 7 }),
      { titleById: new Map(), publishedVersions: published },
    );

    expect(attempt.reviewable).toBe(false);
    expect(attempt.score).toBe(7);
  });

  it("hides partial scores for in-progress attempts", () => {
    const attempt = toRecentAttempt(
      record({ status: "in_progress", score: 3, totalQuestions: 10 }),
      { titleById: new Map(), publishedVersions: published },
    );

    expect(attempt.status).toBe("in_progress");
    expect(attempt.accuracy).toBeNull();
    expect(attempt.cefrEstimate).toBeNull();
    expect(attempt.completedAt).toBeNull();
    expect(attempt.reviewable).toBe(false);
  });
});

describe("isAttemptModule", () => {
  it("accepts listening and reading only", () => {
    expect(isAttemptModule("listening")).toBe(true);
    expect(isAttemptModule("reading")).toBe(true);
    expect(isAttemptModule("writing")).toBe(false);
    expect(isAttemptModule("speaking")).toBe(false);
  });
});
