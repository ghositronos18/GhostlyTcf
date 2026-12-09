import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  HISTORY_PAGE_SIZE,
  clampHistoryPage,
  getAttemptHistory,
  getProgressSummary,
} from "@/lib/progress/loader";
import { AttemptList, AttemptsEmptyState } from "@/components/progress/AttemptList";
import {
  ModuleProgressCard,
  WritingProgressCard,
} from "@/components/progress/ProgressCards";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Progress · GhostlyTCF",
};

interface ProgressPageProps {
  searchParams: Promise<{ page?: string | string[] }>;
}

function readPageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? clampHistoryPage(parsed) : 1;
}

export default async function ProgressHistoryPage({
  searchParams,
}: ProgressPageProps) {
  const { user } = await getAuthenticatedUser();
  const query = await searchParams;
  const requestedPage = readPageParam(query.page);

  const [summary, history] = await Promise.all([
    getProgressSummary(user?.id ?? null),
    getAttemptHistory(user?.id ?? null, requestedPage),
  ]);

  const { page, totalPages, total } = history;
  const firstRow = total === 0 ? 0 : (page - 1) * HISTORY_PAGE_SIZE + 1;
  const lastRow = Math.min(page * HISTORY_PAGE_SIZE, total);

  return (
    <div className="space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          <TrendingUp className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          Attempt history
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold">Your progress</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
          Every attempt you have started, newest first. Scores are stored when
          you complete a test; in-progress attempts can be resumed.
        </p>
      </div>

      <section aria-labelledby="module-progress-heading" className="space-y-4">
        <h2 id="module-progress-heading" className="text-base font-semibold">
          By module
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <ModuleProgressCard progress={summary.modules.listening} />
          <ModuleProgressCard progress={summary.modules.reading} />
          <WritingProgressCard progress={summary.modules.writing} />
        </div>
      </section>

      <section aria-labelledby="attempts-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="attempts-heading" className="text-base font-semibold">
            All attempts
          </h2>
          {total > 0 && (
            <p className="font-mono text-[11px] text-[var(--text-secondary)]">
              Showing {firstRow}–{lastRow} of {total}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-1">
          {history.attempts.length > 0 ? (
            <AttemptList attempts={history.attempts} />
          ) : (
            <div className="py-4">
              <AttemptsEmptyState
                unavailable={history.dataSource === "unavailable"}
              />
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <nav
            aria-label="Attempt history pagination"
            className="flex items-center justify-between gap-3"
          >
            {page > 1 ? (
              <Link
                href={`/dashboard/progress?page=${page - 1}`}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium transition hover:border-sky-500/40"
              >
                Previous
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] opacity-50"
              >
                Previous
              </span>
            )}

            <p className="font-mono text-xs text-[var(--text-secondary)]">
              Page {page} of {totalPages}
            </p>

            {page < totalPages ? (
              <Link
                href={`/dashboard/progress?page=${page + 1}`}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium transition hover:border-sky-500/40"
              >
                Next
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] opacity-50"
              >
                Next
              </span>
            )}
          </nav>
        )}

        <p className="text-xs text-[var(--text-secondary)]">
          CEFR bands are advisory estimates based on your score — not an
          official TCF Canada level.
        </p>
      </section>
    </div>
  );
}
