import type { RecentAttempt } from "./types";

/**
 * Display helpers shared by the progress cards, attempt rows, and history page.
 * Pure and client-safe: no `server-only`, no I/O, no locale dependency.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MODULE_LABEL: Record<RecentAttempt["module"], string> = {
  listening: "Listening",
  reading: "Reading",
};

export function formatPercent(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  return `${Math.round(ratio * 100)}%`;
}

export function formatAttemptDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function statusLabel(attempt: RecentAttempt): string {
  return attempt.status === "completed" ? "Completed" : "In progress";
}

/**
 * Completed attempts are only reviewable while their content version is still
 * published (the runner's `requireTest` enforces the same rule server-side).
 */
export function buildAttemptHref(attempt: RecentAttempt): string | null {
  if (attempt.status === "in_progress" || attempt.reviewable) {
    return `/dashboard/${attempt.module}/${encodeURIComponent(attempt.testId)}?attempt=${encodeURIComponent(attempt.id)}`;
  }
  return null;
}

export function attemptAccessibleLabel(attempt: RecentAttempt): string {
  const parts = [
    MODULE_LABEL[attempt.module],
    attempt.testTitle,
    statusLabel(attempt),
  ];

  if (attempt.status === "completed") {
    parts.push(
      `${attempt.score} of ${attempt.totalQuestions}`,
      formatPercent(attempt.accuracy),
    );
    if (attempt.cefrEstimate) {
      parts.push(`CEFR ${attempt.cefrEstimate}, advisory`);
    }
  }

  return parts.filter(Boolean).join(", ");
}

export function cefrSummaryLabel(attempt: RecentAttempt): string | null {
  if (!attempt.cefrEstimate) return null;
  return `${attempt.cefrEstimate} · advisory`;
}
