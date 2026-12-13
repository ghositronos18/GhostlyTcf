import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lightbulb, ListChecks, PenLine } from "lucide-react";

import { WritingAttemptEditor } from "@/components/writing/WritingAttemptEditor";
import { WritingBookmarkControl } from "@/components/writing/WritingBookmarkControl";
import { getPublishedWritingPromptById } from "@/lib/content/writing";
import { createServerSupabaseClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { isWritingPromptBookmarked } from "@/lib/writing/bookmarks";
import { formatWordRange } from "@/lib/writing/search";

export const dynamic = "force-dynamic";

interface WritingPromptPageProps {
  params: Promise<{ promptId: string }>;
}

export default async function WritingPromptPage({
  params,
}: WritingPromptPageProps) {
  const { promptId } = await params;
  const { dataSource, prompt } = await getPublishedWritingPromptById(promptId);

  if (!prompt) notFound();

  const { user } = await getAuthenticatedUser();
  const supabase = user ? await createServerSupabaseClient() : null;
  const bookmarked = await isWritingPromptBookmarked(
    supabase,
    user?.id ?? null,
    prompt.id,
  );

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/writing"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Writing library
      </Link>

      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-sky-400">
              Tâche {prompt.tache}
            </span>
            <span className="font-mono text-xs text-[var(--text-secondary)]">
              {prompt.category}
            </span>
            {prompt.isGuestPreview ? (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-amber-400">
                Guest preview
              </span>
            ) : null}
          </div>
          <WritingBookmarkControl
            promptId={prompt.id}
            initialBookmarked={bookmarked}
          />
        </div>

        <h1 className="mt-4 font-serif text-3xl font-semibold">
          {prompt.titleFr}
        </h1>
        <p
          lang="fr"
          className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]"
        >
          {prompt.instructionsFr}
        </p>
        {prompt.instructionsEn ? (
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {prompt.instructionsEn}
          </p>
        ) : null}

        <p className="mt-4 font-mono text-xs text-[var(--text-secondary)]">
          {formatWordRange(prompt.minWords, prompt.maxWords)} · Source: {dataSource}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section
            aria-labelledby="approach-heading"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
          >
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h2 id="approach-heading" className="text-base font-semibold">
                How to approach it
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              {prompt.guidanceEn}
            </p>
          </section>

          {prompt.usefulPhrases.length > 0 ? (
            <section
              aria-labelledby="phrases-heading"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
            >
              <div className="flex items-center gap-2">
                <PenLine className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <h2 id="phrases-heading" className="text-base font-semibold">
                  Useful phrases
                </h2>
              </div>
              <ul className="mt-3 flex flex-wrap gap-2">
                {prompt.usefulPhrases.map((phrase) => (
                  <li
                    key={phrase}
                    lang="fr"
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3 py-1 text-sm"
                  >
                    {phrase}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {prompt.vocabulary.length > 0 ? (
            <section
              aria-labelledby="vocabulary-heading"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
            >
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <h2 id="vocabulary-heading" className="text-base font-semibold">
                  Vocabulary
                </h2>
              </div>
              <dl className="mt-3 divide-y divide-[var(--border-subtle)]">
                {prompt.vocabulary.map((entry) => (
                  <div
                    key={entry.term}
                    className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <dt lang="fr" className="text-sm font-semibold">
                      {entry.term}
                    </dt>
                    <dd className="text-sm text-[var(--text-secondary)]">
                      {entry.meaning}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <section
            aria-labelledby="checklist-heading"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
          >
            <h2 id="checklist-heading" className="text-base font-semibold">
              Before you submit
            </h2>
            <ul className="mt-3 space-y-2.5">
              {[
                `Stay within ${formatWordRange(prompt.minWords, prompt.maxWords)}.`,
                "Answer every part of the task, not just the first line.",
                "Leave a minute to re-read for agreement and accents.",
                "Reveal the example only after you have drafted your own version.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <WritingAttemptEditor
        promptId={prompt.id}
        minWords={prompt.minWords}
        maxWords={prompt.maxWords}
        signedIn={Boolean(user)}
      />
    </div>
  );
}
