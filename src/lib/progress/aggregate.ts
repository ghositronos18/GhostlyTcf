import type { CefrLevel } from "@/lib/content/authoring";
import type { AttemptRecord } from "@/lib/attempts/store";
import { estimateCefr } from "@/lib/attempts/scoring";
import type {
  AttemptModule,
  ModuleProgress,
  RecentAttempt,
  WritingProgress,
} from "./types";

/**
 * Pure aggregation for the progress dashboard.
 *
 * Everything here derives from stored attempt rows. Correctness is never
 * recomputed from answers: `score` and `total_questions` are written by the
 * server at completion time, and `cefr_estimate` is the stored advisory value.
 */

export const CEFR_RANK: Readonly<Record<CefrLevel, number>> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

export function accuracyOf(score: number, total: number): number | null {
  if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  return Math.max(0, Math.min(1, score / total));
}

/**
 * Stored estimate first; recompute only for legacy rows where the completion
 * did not persist one. In-progress attempts never get an estimate because a
 * partial score would produce a meaningless band.
 */
export function resolveAttemptCefr(attempt: AttemptRecord): CefrLevel | null {
  if (attempt.status !== "completed") return null;
  if (attempt.cefrEstimate) return attempt.cefrEstimate;
  return estimateCefr(attempt.score, attempt.totalQuestions);
}

function completionKey(attempt: AttemptRecord): string {
  return attempt.completedAt ?? attempt.updatedAt;
}

function isCompletedForStats(
  attempt: AttemptRecord,
  module: AttemptModule,
): boolean {
  return (
    attempt.module === module &&
    attempt.status === "completed" &&
    attempt.totalQuestions > 0
  );
}

export function emptyModuleProgress(module: AttemptModule): ModuleProgress {
  return {
    module,
    completedAttempts: 0,
    averageAccuracy: null,
    bestAccuracy: null,
    bestCefr: null,
    latestCefr: null,
    latestCompletedAt: null,
  };
}

export function aggregateModuleProgress(
  module: AttemptModule,
  attempts: readonly AttemptRecord[],
): ModuleProgress {
  const completed = attempts
    .filter((attempt) => isCompletedForStats(attempt, module))
    .slice()
    .sort((left, right) => completionKey(right).localeCompare(completionKey(left)));

  if (completed.length === 0) return emptyModuleProgress(module);

  const accuracies = completed
    .map((attempt) => accuracyOf(attempt.score, attempt.totalQuestions))
    .filter((accuracy): accuracy is number => accuracy !== null);

  if (accuracies.length === 0) return emptyModuleProgress(module);

  const latest = completed[0];
  if (!latest) return emptyModuleProgress(module);

  const levels = completed
    .map(resolveAttemptCefr)
    .filter((level): level is CefrLevel => level !== null);

  const bestCefr =
    levels.length === 0
      ? null
      : levels.reduce((best, level) =>
          CEFR_RANK[level] > CEFR_RANK[best] ? level : best,
        );

  return {
    module,
    completedAttempts: completed.length,
    averageAccuracy:
      accuracies.reduce((sum, accuracy) => sum + accuracy, 0) /
      accuracies.length,
    bestAccuracy: Math.max(...accuracies),
    bestCefr,
    latestCefr: resolveAttemptCefr(latest),
    latestCompletedAt: latest.completedAt,
  };
}

export function emptyWritingProgress(): WritingProgress {
  return {
    module: "writing",
    bookmarkedPrompts: 0,
    submittedPrompts: 0,
    totalPrompts: 0,
  };
}

export interface AttemptTitleContext {
  /** `tests.id -> title`. Missing ids fall back to a generic label. */
  titleById: ReadonlyMap<string, string>;
  /** Content versions still published. */
  publishedVersions: ReadonlySet<string>;
}

const MODULE_LABEL: Record<AttemptModule, string> = {
  listening: "Listening",
  reading: "Reading",
};

export function isAttemptModule(value: string): value is AttemptModule {
  return value === "listening" || value === "reading";
}

export function toRecentAttempt(
  attempt: AttemptRecord,
  context: AttemptTitleContext,
): RecentAttempt {
  const attemptModule = attempt.module as AttemptModule;
  const completed = attempt.status === "completed";

  return {
    id: attempt.id,
    module: attemptModule,
    testId: attempt.testId,
    testTitle:
      context.titleById.get(attempt.testId) ??
      `${MODULE_LABEL[attemptModule] ?? "Practice"} practice test`,
    status: completed ? "completed" : "in_progress",
    score: attempt.score,
    totalQuestions: attempt.totalQuestions,
    accuracy: completed
      ? accuracyOf(attempt.score, attempt.totalQuestions)
      : null,
    cefrEstimate: resolveAttemptCefr(attempt),
    completedAt: attempt.completedAt,
    updatedAt: attempt.updatedAt,
    reviewable: completed && context.publishedVersions.has(attempt.contentVersion),
  };
}
