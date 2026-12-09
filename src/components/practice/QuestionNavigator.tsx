"use client";

import type { AttemptProgress, NavigatorItem } from "@/lib/attempts/ui-model";

interface QuestionNavigatorProps {
  items: NavigatorItem[];
  currentQuestionId: string | null;
  progress: AttemptProgress;
  onSelect: (questionId: string) => void;
}

export function QuestionNavigator({
  items,
  currentQuestionId,
  progress,
  onSelect,
}: QuestionNavigatorProps) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
          Progress
        </p>
        <p className="font-mono text-xs text-[var(--text-secondary)]">
          {progress.answered} / {progress.total}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Test progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
      >
        <div
          className="h-full rounded-full bg-sky-400 transition-[width]"
          style={{ width: `${progress.percent}%` }}
        />
      </div>

      <nav aria-label="Questions" className="mt-4 flex flex-wrap gap-2">
        {items.map((item) => {
          const isCurrent = item.questionId === currentQuestionId;
          return (
            <button
              key={item.questionId}
              type="button"
              onClick={() => onSelect(item.questionId)}
              aria-current={isCurrent ? "true" : undefined}
              aria-label={`Question ${item.questionNumber}${
                item.answered ? ", answered" : ", unanswered"
              }`}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-xs transition ${
                item.answered
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
              } ${isCurrent ? "ring-2 ring-sky-400/70 ring-offset-2 ring-offset-[var(--bg-surface)]" : ""}`}
            >
              {item.questionNumber}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
