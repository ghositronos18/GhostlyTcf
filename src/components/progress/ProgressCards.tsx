import Link from "next/link";
import { ArrowRight, BookOpenText, Headphones, PenLine } from "lucide-react";
import type { ModuleProgress, WritingProgress } from "@/lib/progress/types";
import { MODULE_LABEL, formatPercent } from "@/lib/progress/format";

/**
 * Per-module progress cards. Reading-only data model: attempts exist for
 * Listening and Reading, while Writing is bookmark-based (no attempt rows).
 */

export function ModuleProgressCard({ progress }: { progress: ModuleProgress }) {
  const Icon = progress.module === "listening" ? Headphones : BookOpenText;
  const label = MODULE_LABEL[progress.module];
  const hasAttempts = progress.completedAttempts > 0;

  return (
    <article
      aria-labelledby={`progress-${progress.module}`}
      className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-elevated)]">
            <Icon className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </span>
          <h3
            id={`progress-${progress.module}`}
            className="text-sm font-semibold"
          >
            {label}
          </h3>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          {hasAttempts ? `${progress.completedAttempts} completed` : "New"}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Average
          </dt>
          <dd className="mt-0.5 text-lg font-semibold">
            {formatPercent(progress.averageAccuracy)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Best
          </dt>
          <dd className="mt-0.5 text-lg font-semibold">
            {formatPercent(progress.bestAccuracy)}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-xs text-[var(--text-secondary)]">
        {progress.latestCefr ? (
          <>
            Latest CEFR estimate:{" "}
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] text-sky-300">
              {progress.latestCefr} · advisory
            </span>
          </>
        ) : (
          "No completed attempts yet."
        )}
      </p>

      <Link
        href={`/dashboard/${progress.module}`}
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
      >
        Practice {label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </article>
  );
}

export function WritingProgressCard({ progress }: { progress: WritingProgress }) {
  const hasBookmarks = progress.bookmarkedPrompts > 0;

  return (
    <article
      aria-labelledby="progress-writing"
      className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-elevated)]">
            <PenLine className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </span>
          <h3 id="progress-writing" className="text-sm font-semibold">
            Writing
          </h3>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          Library
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Submitted
          </p>
          <p className="mt-0.5 text-lg font-semibold">
            {progress.submittedPrompts}
            <span className="text-sm font-normal text-[var(--text-secondary)]">
              {" "}
              of {progress.totalPrompts}
            </span>
          </p>
        </div>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Saved prompts
          </p>
          <p className="mt-0.5 text-lg font-semibold">
            {progress.bookmarkedPrompts}
          </p>
        </div>
      </div>

      <p className="mt-3 text-xs text-[var(--text-secondary)]">
        {hasBookmarks
          ? "Keep building your task bank — bookmarks are saved to your account."
          : "Save prompts to build your personal task bank before writing."}
      </p>

      <Link
        href="/dashboard/writing"
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
      >
        Browse prompts <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </article>
  );
}
