import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AttemptRecord } from "@/lib/attempts/store";
import {
  aggregateModuleProgress,
  toRecentAttempt,
} from "@/lib/progress/aggregate";
import { emptyProgressSummary } from "@/lib/progress/loader";
import type { ProgressSummary } from "@/lib/progress/types";
import { collectKeys } from "../support/in-memory-attempt-store";

/**
 * Step 7 leak guardrail.
 *
 * Attempt history and dashboard progress are aggregate DTOs. None of the
 * per-question answer material that the review payload carries may appear in
 * them, and `answers` itself must never be forwarded.
 */

const FORBIDDEN_KEYS = [
  "answers",
  "correctOptionId",
  "selectedOptionId",
  "explanationEn",
  "transcriptFr",
  "translationEn",
  "keySentence",
  "distractorExplanations",
  "vocabulary",
  "modelAnswer",
  "modelAnswerFr",
  "promptText",
  "passageText",
  "options",
];

const FORBIDDEN_VALUES = [
  "Option A",
  "the correct answer",
  "Transcription secrète",
  "Réponse modèle",
];

function record(overrides: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    id: "attempt-1",
    userId: "user-1",
    module: "reading",
    testId: "rd-test-01",
    contentVersion: "2026.12.07-starter",
    status: "completed",
    score: 8,
    totalQuestions: 10,
    cefrEstimate: "B2",
    answers: {
      q1: { selectedOptionId: "a", answeredAt: "2026-12-09T10:00:00.000Z" },
    },
    completedAt: "2026-12-09T10:00:00.000Z",
    createdAt: "2026-12-09T09:00:00.000Z",
    updatedAt: "2026-12-09T10:00:00.000Z",
    ...overrides,
  };
}

function buildSummary(attempts: AttemptRecord[]): ProgressSummary {
  return {
    dataSource: "supabase",
    modules: {
      listening: aggregateModuleProgress("listening", attempts),
      reading: aggregateModuleProgress("reading", attempts),
      writing: {
        module: "writing",
        bookmarkedPrompts: 2,
        submittedPrompts: 1,
        totalPrompts: 3,
      },
    },
    recentAttempts: attempts.map((attempt) =>
      toRecentAttempt(attempt, {
        titleById: new Map([["rd-test-01", "Reading practice 1"]]),
        publishedVersions: new Set(["2026.12.07-starter"]),
      }),
    ),
    totals: { completedAttempts: 1, bookmarks: 2 },
  };
}

describe("progress DTO leak boundary", () => {
  it("never carries answer material or per-question keys", () => {
    const summary = buildSummary([record()]);
    const serialized = JSON.stringify(summary);
    const keys = collectKeys(summary);

    for (const key of FORBIDDEN_KEYS) {
      expect(keys.has(key)).toBe(false);
    }
    for (const value of FORBIDDEN_VALUES) {
      expect(serialized).not.toContain(value);
    }
  });

  it("keeps the selected option id out even though the record has answers", () => {
    const summary = buildSummary([record()]);
    expect(JSON.stringify(summary)).not.toContain("selectedOptionId");
    expect(JSON.stringify(summary)).not.toContain('"a"');
  });

  it("only exposes whitelisted recent-attempt keys", () => {
    const summary = buildSummary([record()]);
    const [attempt] = summary.recentAttempts;
    if (!attempt) throw new Error("expected a recent attempt");

    expect(Object.keys(attempt).sort()).toEqual(
      [
        "accuracy",
        "cefrEstimate",
        "completedAt",
        "id",
        "module",
        "reviewable",
        "score",
        "status",
        "testId",
        "testTitle",
        "totalQuestions",
        "updatedAt",
      ].sort(),
    );
  });

  it("returns an empty, unavailable summary without a user", () => {
    const summary = emptyProgressSummary();

    expect(summary.dataSource).toBe("unavailable");
    expect(summary.recentAttempts).toEqual([]);
    expect(summary.modules.listening.completedAttempts).toBe(0);
    expect(summary.modules.reading.averageAccuracy).toBeNull();
    expect(summary.modules.writing.bookmarkedPrompts).toBe(0);
    expect(JSON.stringify(summary)).not.toContain("transcriptFr");
  });
});
