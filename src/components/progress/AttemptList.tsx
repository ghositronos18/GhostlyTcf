import Link from "next/link";
import {
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  Clock3,
  Headphones,
} from "lucide-react";
import type { RecentAttempt } from "@/lib/progress/types";
import {
  MODULE_LABEL,
  attemptAccessibleLabel,
  buildAttemptHref,
  cefrSummaryLabel,
  formatAttemptDate,
  formatPercent,
  statusLabel,
} from "@/lib/progress/format";

/**
 * Attempt list rows.
 *
 * Aggregate-only by construction: `RecentAttempt` has no `answers`, selected
 * options, transcripts, or explanations, so nothing here can leak answer
 * material. The review link reuses the module runner (`?attempt=`), which is
 * the only place the reveal payload is served.
 */

function ModuleIcon({ module }: { module: RecentAttempt["module"] }) {
  const Icon = module === "listening" ? Headphones : BookOpenText;
  return <Icon className="h-4 w-4 text-sky-400" aria-hidden="true" />;
}

function StatusChip({ attempt }: { attempt: RecentAttempt }) {
  const completed = attempt.status === "completed";
  const Icon = completed ? CheckCircle2 : Clock3;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] ${
        completed
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : "border-amber-500/30 bg-amber-500/10 text-amber-300"
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {statusLabel(attempt)}
    </span>
  );
}

function AttemptAction({ attempt }: { attempt: RecentAttempt }) {
  const href = buildAttemptHref(attempt);

  if (!href) {
    return (
      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
        Review unavailable — test content updated
      </span>
    );
  }

  const label = attempt.status === "in_progress" ? "Continue" : "Review";

  return (
    <Link
      href={href}
      aria-label={`${label} ${attemptAccessibleLabel(attempt)}`}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
    >
      {label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

export function AttemptRow({ attempt }: { attempt: RecentAttempt }) {
  const cefr = cefrSummaryLabel(attempt);
  const date = formatAttemptDate(
    attempt.status === "completed" ? attempt.completedAt : attempt.updatedAt,
  );

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            <ModuleIcon module={attempt.module} />
            {MODULE_LABEL[attempt.module]}
          </span>
          <StatusChip attempt={attempt} />
        </div>

        <p className="truncate text-sm font-medium">{attempt.testTitle}</p>

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[var(--text-secondary)]">
          {attempt.status === "completed" ? (
            <span>
              {attempt.score}/{attempt.totalQuestions} ·{" "}
              {formatPercent(attempt.accuracy)}
            </span>
          ) : (
            <span>Not finished</span>
          )}
          {cefr && (
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300">
              {cefr}
            </span>
          )}
          {date && (
            <time dateTime={attempt.completedAt ?? attempt.updatedAt}>
              {date}
            </time>
          )}
        </p>
      </div>

      <div className="shrink-0 sm:pl-4">
        <AttemptAction attempt={attempt} />
      </div>
    </li>
  );
}

export function AttemptList({ attempts }: { attempts: RecentAttempt[] }) {
  return (
    <ul className="divide-y divide-[var(--border-subtle)]">
      {attempts.map((attempt) => (
        <AttemptRow key={attempt.id} attempt={attempt} />
      ))}
    </ul>
  );
}

export function AttemptsEmptyState({
  unavailable = false,
}: {
  unavailable?: boolean;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
      <p className="text-sm text-[var(--text-secondary)]">
        {unavailable
          ? "Progress is temporarily unavailable."
          : "No attempts yet. Start with a Listening or Reading test."}
      </p>
    </div>
  );
}
