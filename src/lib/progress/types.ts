import type { CefrLevel } from "@/lib/content/authoring";

/**
 * Progress DTOs.
 *
 * These types are the leak boundary for Step 7: history and dashboard payloads
 * carry aggregates only. No selected option, correct option, transcript,
 * translation, explanation, or vocabulary value may ever be added here.
 */

export type ProgressModule = "listening" | "reading" | "writing";
export type AttemptModule = "listening" | "reading";

export interface ModuleProgress {
  module: AttemptModule;
  completedAttempts: number;
  /** Ratio in `[0, 1]`, or `null` when there is no completed attempt. */
  averageAccuracy: number | null;
  /** Ratio in `[0, 1]`, or `null` when there is no completed attempt. */
  bestAccuracy: number | null;
  /** Highest stored estimate across completed attempts. Advisory only. */
  bestCefr: CefrLevel | null;
  /** Estimate of the most recently completed attempt. Advisory only. */
  latestCefr: CefrLevel | null;
  latestCompletedAt: string | null;
}

export interface WritingProgress {
  module: "writing";
  bookmarkedPrompts: number;
  /** Distinct prompts the user has submitted at least one attempt for. */
  submittedPrompts: number;
  totalPrompts: number;
}

export interface RecentAttempt {
  id: string;
  module: AttemptModule;
  testId: string;
  testTitle: string;
  status: "in_progress" | "completed";
  score: number;
  totalQuestions: number;
  /** `null` while in progress (the score is not final yet). */
  accuracy: number | null;
  /** `null` while in progress; advisory only when present. */
  cefrEstimate: CefrLevel | null;
  completedAt: string | null;
  updatedAt: string;
  /** `true` only when completed and the attempt's content version is published. */
  reviewable: boolean;
}

export interface ProgressSummary {
  dataSource: "supabase" | "unavailable";
  modules: {
    listening: ModuleProgress;
    reading: ModuleProgress;
    writing: WritingProgress;
  };
  recentAttempts: RecentAttempt[];
  totals: {
    completedAttempts: number;
    bookmarks: number;
  };
}

export interface AttemptHistoryPage {
  dataSource: "supabase" | "unavailable";
  attempts: RecentAttempt[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
