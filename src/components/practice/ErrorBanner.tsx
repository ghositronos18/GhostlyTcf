"use client";

import type { PracticeAttemptError } from "./usePracticeAttempt";

export function ErrorBanner({
  error,
  onDismiss,
}: {
  error: PracticeAttemptError;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 sm:flex-row sm:items-center sm:justify-between"
    >
      <span>
        {error.message}
        {error.questionNumbers && error.questionNumbers.length > 0
          ? ` Unanswered: ${error.questionNumbers.join(", ")}.`
          : ""}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="self-start text-xs font-semibold uppercase tracking-wider hover:underline sm:self-auto"
      >
        Dismiss
      </button>
    </div>
  );
}
