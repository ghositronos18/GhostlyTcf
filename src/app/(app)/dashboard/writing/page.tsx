import { PenLine } from "lucide-react";

import { WritingLibrary } from "@/components/writing/WritingLibrary";
import { getPublishedWritingPrompts } from "@/lib/content/writing";
import { createServerSupabaseClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { getBookmarkedWritingPromptIds } from "@/lib/writing/bookmarks";
import { parseTacheParam } from "@/lib/writing/search";

export const dynamic = "force-dynamic";

interface WritingLibraryPageProps {
  searchParams: Promise<{ tache?: string | string[] }>;
}

export default async function WritingLibraryPage({
  searchParams,
}: WritingLibraryPageProps) {
  const query = await searchParams;
  const initialTache = parseTacheParam(query.tache);

  const [{ dataSource, contentVersion, prompts }, { user }] = await Promise.all([
    getPublishedWritingPrompts(),
    getAuthenticatedUser(),
  ]);

  // Bookmarks are read with the user's own client; owner RLS decides visibility.
  const supabase = user ? await createServerSupabaseClient() : null;
  const bookmarkedIds = await getBookmarkedWritingPromptIds(
    supabase,
    user?.id ?? null,
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
            Writing Practice · {contentVersion}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold">
            Write for the three TCF tâches
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            Filter prompts by tâche, search by topic, and save the ones you want to
            revisit. Every prompt stays hidden behind a reveal, so you can draft
            first and compare later. Free, forever.
          </p>
        </div>
        <span className="w-fit rounded-full border border-[var(--border-subtle)] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
          Source: {dataSource}
        </span>
      </div>

      <section aria-labelledby="prompt-library" className="space-y-4">
        <div className="flex items-center gap-2">
          <PenLine className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 id="prompt-library" className="text-base font-semibold">
            Prompt library
          </h2>
        </div>

        <WritingLibrary
          prompts={prompts}
          bookmarkedIds={bookmarkedIds}
          initialTache={initialTache}
        />
      </section>
    </div>
  );
}
