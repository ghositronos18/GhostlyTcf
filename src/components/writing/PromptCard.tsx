"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import type { PublicWritingPrompt } from "@/lib/content/public";
import { formatWordRange } from "@/lib/writing/search";
import { BookmarkButton } from "./BookmarkButton";

interface PromptCardProps {
  prompt: PublicWritingPrompt;
  bookmarked: boolean;
  onBookmarkChange: (promptId: string, bookmarked: boolean) => void;
  onError: (message: string) => void;
}

/**
 * Library card. Shows only public prompt metadata — never the model answer,
 * guidance, phrases, or vocabulary; those belong to the detail route.
 *
 * The title link is stretched over the card with an `after:` overlay so the
 * whole surface is clickable without nesting the bookmark button inside an
 * anchor (which would be invalid HTML).
 */
export function PromptCard({
  prompt,
  bookmarked,
  onBookmarkChange,
  onError,
}: PromptCardProps) {
  return (
    <article className="group relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition hover:border-sky-500/40 focus-within:border-sky-500/60">
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-sky-400">
          Tâche {prompt.tache}
        </span>
        <BookmarkButton
          promptId={prompt.id}
          initialBookmarked={bookmarked}
          onToggle={(next) => onBookmarkChange(prompt.id, next)}
          onError={onError}
        />
      </div>

      <p className="mt-4 font-mono text-xs text-[var(--text-secondary)]">
        {prompt.category}
      </p>
      <h3 className="mt-1 font-serif text-lg font-semibold">
        <Link
          href={`/dashboard/writing/${prompt.id}`}
          className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-sky-400 focus-visible:underline"
        >
          {prompt.titleFr}
        </Link>
      </h3>
      <p
        className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]"
        lang="fr"
      >
        {prompt.instructionsFr}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
          {formatWordRange(prompt.minWords, prompt.maxWords)}
        </span>
        {prompt.isGuestPreview ? (
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-amber-400">
            Guest preview
          </span>
        ) : null}
      </div>

      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-400">
        View prompt
        <ArrowRight
          className="h-4 w-4 transition group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </span>
    </article>
  );
}
