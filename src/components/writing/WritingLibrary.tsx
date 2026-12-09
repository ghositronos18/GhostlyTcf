"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { ErrorBanner } from "@/components/practice/ErrorBanner";
import type { PublicWritingPrompt } from "@/lib/content/public";
import {
  countByTache,
  countForTache,
  filterPrompts,
  type TacheFilter,
} from "@/lib/writing/search";
import { PromptCard } from "./PromptCard";

interface WritingLibraryProps {
  prompts: PublicWritingPrompt[];
  bookmarkedIds: string[];
  initialTache: TacheFilter;
}

const TACHE_TABS: { value: TacheFilter; label: string }[] = [
  { value: 0, label: "Toutes" },
  { value: 1, label: "Tâche 1" },
  { value: 2, label: "Tâche 2" },
  { value: 3, label: "Tâche 3" },
];

/**
 * Client-side library: tâche tabs, accent-insensitive search, and a saved-only
 * filter over the preloaded published prompts.
 *
 * The active tâche is mirrored into `?tache=` so the view is shareable and
 * survives a reload; everything else stays in local state.
 */
export function WritingLibrary({
  prompts,
  bookmarkedIds,
  initialTache,
}: WritingLibraryProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [tache, setTache] = useState<TacheFilter>(initialTache);
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(
    () => new Set(bookmarkedIds),
  );
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => countByTache(prompts), [prompts]);
  const filtered = useMemo(
    () =>
      filterPrompts(prompts, {
        tache,
        query,
        savedOnly: savedOnly && savedIds.size > 0,
        savedIds,
      }),
    [prompts, tache, query, savedOnly, savedIds],
  );

  function selectTache(next: TacheFilter) {
    setTache(next);
    const search = next === 0 ? "" : `?tache=${next}`;
    router.replace(`${pathname}${search}`, { scroll: false });
  }

  function clearFilters() {
    setTache(0);
    setQuery("");
    setSavedOnly(false);
    router.replace(pathname, { scroll: false });
  }

  function handleBookmarkChange(promptId: string, bookmarked: boolean) {
    setSavedIds((current) => {
      const next = new Set(current);
      if (bookmarked) next.add(promptId);
      else next.delete(promptId);
      return next;
    });
  }

  const hasActiveFilters = tache !== 0 || query.trim() !== "" || savedOnly;

  return (
    <div className="space-y-6">
      {error ? (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      ) : null}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div
          role="group"
          aria-label="Filter by tâche"
          className="flex flex-wrap gap-2"
        >
          {TACHE_TABS.map((tab) => {
            const active = tache === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => selectTache(tab.value)}
                aria-pressed={active}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                  active
                    ? "border-sky-500/50 bg-sky-500/10 text-sky-400 ring-2 ring-sky-500/30"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
                <span className="text-[10px] opacity-70">
                  {countForTache(counts, tab.value)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative">
            <label htmlFor="writing-search" className="sr-only">
              Search prompts
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              id="writing-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Title, topic, or instruction"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-sky-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 sm:w-72"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {savedIds.size > 0 ? (
            <button
              type="button"
              onClick={() => setSavedOnly((current) => !current)}
              aria-pressed={savedOnly}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-xs transition ${
                savedOnly
                  ? "border-sky-500/50 bg-sky-500/10 text-sky-400"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Saved
              <span className="text-[10px] opacity-70">{savedIds.size}</span>
            </button>
          ) : null}
        </div>
      </div>

      <p
        aria-live="polite"
        className="font-mono text-xs text-[var(--text-secondary)]"
      >
        {filtered.length} {filtered.length === 1 ? "prompt" : "prompts"}
      </p>

      {prompts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-medium">No published writing prompts yet</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Prompts appear here once content is published.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-medium">No prompts match these filters</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Try a different tâche or search term.
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-400 hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((prompt) => (
            <PromptCard
              key={prompt.id}
              prompt={prompt}
              bookmarked={savedIds.has(prompt.id)}
              onBookmarkChange={handleBookmarkChange}
              onError={setError}
            />
          ))}
        </div>
      )}
    </div>
  );
}
