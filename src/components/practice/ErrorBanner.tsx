"use client";

export function ErrorBanner({
  message,
  details,
  onDismiss,
}: {
  message: string;
  details?: string[];
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 sm:flex-row sm:items-center sm:justify-between"
    >
      <span>
        {message}
        {details && details.length > 0 ? ` ${details.join(" ")}` : ""}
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
