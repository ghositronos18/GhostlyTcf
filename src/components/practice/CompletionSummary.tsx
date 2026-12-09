"use client";

import Link from "next/link";
import type { Ref } from "react";
import { ArrowLeft, LayoutDashboard, Loader2, RotateCcw } from "lucide-react";
import type { AttemptView } from "@/lib/attempts/schemas";
import type { ReviewReveals } from "@/lib/attempts/ui-model";
import {
  getReveal,
  getScoreLabel,
  getScorePercent,
} from "@/lib/attempts/ui-model";
import { RevealPanel } from "./RevealPanel";

interface CompletionSummaryProps {
  view: AttemptView;
  reveals: ReviewReveals;
  retaking: boolean;
  onRetake: () => void;
  /** Module landing page used by the "back" action. */
  backHref?: string;
  backLabel?: string;
  /** Focus target used by the runner right after finishing. */
  headingRef?: Ref<HTMLHeadingElement>;
}

export function CompletionSummary({
  view,
  reveals,
  retaking,
  onRetake,
  backHref = "/dashboard/listening",
  backLabel = "Listening",
  headingRef,
}: CompletionSummaryProps) {
  const { attempt } = view;
  const scorePercent = getScorePercent(attempt.score, attempt.totalQuestions);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Test complete
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-1 font-serif text-2xl font-semibold focus:outline-none"
        >
          {view.test.title}
        </h1>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Score
            </p>
            <p className="mt-1 text-2xl font-semibold">
              {getScoreLabel(attempt.score, attempt.totalQuestions)}
            </p>
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              {scorePercent}% correct
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              CEFR estimate
            </p>
            <p className="mt-1 text-2xl font-semibold">
              {attempt.cefrEstimate ?? "—"}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Advisory — not an official TCF Canada level.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Completed
            </p>
            <p className="mt-1 text-sm font-medium">
              {formatCompletedAt(attempt.completedAt)}
            </p>
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              {attempt.contentVersion}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetake}
            disabled={retaking}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {retaking ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            )}
            {retaking ? "Starting…" : "Retake test"}
          </button>
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium transition hover:border-sky-500/40"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to {backLabel}
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium transition hover:border-sky-500/40"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Dashboard
          </Link>
        </div>
      </section>

      <section aria-labelledby="review-heading" className="space-y-4">
        <h2 id="review-heading" className="text-base font-semibold">
          Full review
        </h2>
        {view.test.questions.map((question) => {
          const reveal = getReveal(reveals, question.id);
          if (!reveal) return null;
          return (
            <div key={question.id} className="space-y-3">
              <p className="text-sm font-medium">
                Question {question.questionNumber}: {question.promptText}
              </p>
              <RevealPanel question={question} reveal={reveal} />
            </div>
          );
        })}
      </section>
    </div>
  );
}

function formatCompletedAt(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
