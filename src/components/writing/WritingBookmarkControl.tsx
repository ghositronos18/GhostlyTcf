"use client";

import { useState } from "react";

import { ErrorBanner } from "@/components/practice/ErrorBanner";
import { BookmarkButton } from "./BookmarkButton";

/**
 * Detail-page bookmark control. The full-width button has nowhere to render an
 * inline error, so this wrapper pairs it with the shared `ErrorBanner` and keeps
 * the failure visible and dismissible.
 */
export function WritingBookmarkControl({
  promptId,
  initialBookmarked,
}: {
  promptId: string;
  initialBookmarked: boolean;
}) {
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <BookmarkButton
        promptId={promptId}
        initialBookmarked={initialBookmarked}
        variant="full"
        onError={setError}
      />
      {error ? (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      ) : null}
    </div>
  );
}
