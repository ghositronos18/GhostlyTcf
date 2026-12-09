"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  WritingClientError,
  describeWritingError,
  setBookmarkRequest,
} from "@/lib/writing/client";

interface BookmarkButtonProps {
  promptId: string;
  initialBookmarked: boolean;
  variant?: "icon" | "full";
  onError?: (message: string) => void;
  onToggle?: (bookmarked: boolean) => void;
}

/**
 * Optimistic bookmark toggle.
 *
 * The state flips immediately, the API call follows, and a failure reverts the
 * flip and reports a message. `aria-pressed` plus a visible/filled icon makes
 * the state available to assistive tech and impossible to read as colour alone.
 */
export function BookmarkButton({
  promptId,
  initialBookmarked,
  variant = "icon",
  onError,
  onToggle,
}: BookmarkButtonProps) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  async function handleToggle() {
    if (pending) return;

    const next = !bookmarked;
    setBookmarked(next);
    setPending(true);

    try {
      const result = await setBookmarkRequest("writing_prompt", promptId, next);
      setBookmarked(result.bookmarked);
      onToggle?.(result.bookmarked);
    } catch (error) {
      setBookmarked(!next);

      if (error instanceof WritingClientError && error.status === 401) {
        router.replace(`/signin?next=${encodeURIComponent(pathname)}`);
        return;
      }

      const message =
        error instanceof WritingClientError
          ? describeWritingError(error)
          : "Could not update your saved prompts. Try again.";
      onError?.(message);
    } finally {
      setPending(false);
    }
  }

  const label = bookmarked ? "Saved" : "Save prompt";
  const Icon = bookmarked ? BookmarkCheck : Bookmark;

  if (variant === "full") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={bookmarked}
        aria-busy={pending}
        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition ${
          bookmarked
            ? "border-sky-500/50 bg-sky-500/10 text-sky-400"
            : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        }`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={bookmarked}
      aria-busy={pending}
      aria-label={label}
      title={label}
      className={`relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
        bookmarked
          ? "border-sky-500/50 bg-sky-500/10 text-sky-400"
          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
