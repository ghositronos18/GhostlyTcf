import Link from "next/link";
import {
  ArrowRight,
  BookOpenText,
  Headphones,
  Layers,
  Mic,
  PenLine,
} from "lucide-react";
import { getDashboardOverviewData } from "@/lib/content/loader";
import { getProgressSummary } from "@/lib/progress/loader";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { AttemptList, AttemptsEmptyState } from "@/components/progress/AttemptList";
import {
  ModuleProgressCard,
  WritingProgressCard,
} from "@/components/progress/ProgressCards";
import { DashboardBillingSection } from "@/components/payments/DashboardBillingSection";
import { SERVER_PAYMENT_CATALOG } from "@/lib/payments-catalog";

export const dynamic = "force-dynamic";

export default async function DashboardOverviewPage() {
  const { user } = await getAuthenticatedUser();
  const [data, progress] = await Promise.all([
    getDashboardOverviewData({
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
    }),
    getProgressSummary(user?.id ?? null),
  ]);

  const nextExpiryLabel = data.userSummary.nextExpiry
    ? `Next expiry: ${new Date(data.userSummary.nextExpiry).toLocaleDateString()}`
    : "No active batch";

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
            TCF Canada Workspace · {data.contentVersion}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold">
            Welcome to your study dashboard
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Data source:{" "}
            <code className="font-mono text-[var(--text-primary)]">
              {data.dataSource}
            </code>{" "}
            · Core Listening, Reading, and Writing remain free forever.
          </p>
        </div>
      </div>

      {/* Progress Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Completed Tests" value={String(data.userSummary.completedAttempts)} />
        <StatTile label="Saved Bookmarks" value={String(data.userSummary.bookmarkCount)} />
        <StatTile
          label="Unique Questions"
          value={data.userSummary.hasUniqueUnlock ? "Unlocked" : "Locked"}
          hint="Lifetime, once unlocked."
        />
        <StatTile
          label="AI Speaking Credits"
          value={`${data.userSummary.aiCreditBalance} credits`}
          hint={nextExpiryLabel}
        />
      </div>

      {/* Flutterwave Verification Banner + Checkout */}
      <DashboardBillingSection
        products={SERVER_PAYMENT_CATALOG}
        hasUniqueBank={data.userSummary.hasUniqueUnlock}
      />

      {/* Module Cards */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ModuleCard
          href="/dashboard/listening"
          icon={<Headphones className="h-5 w-5 text-sky-400" />}
          badge="FREE"
          title="Listening Practice"
          meta={`${data.counts.listeningTests} tests · ${data.counts.listeningQuestions} questions`}
          description="Audio tests with 0.75x / 1x / 1.25x speed controls and full French + English explanation reveals."
        />
        <ModuleCard
          href="/dashboard/reading"
          icon={<BookOpenText className="h-5 w-5 text-sky-400" />}
          badge="FREE"
          title="Reading Practice"
          meta={`${data.counts.readingTests} tests · ${data.counts.readingQuestions} questions`}
          description="Split-screen passages and multiple-choice questions with post-answer vocabulary support."
        />
        <ModuleCard
          href="/dashboard/writing"
          icon={<PenLine className="h-5 w-5 text-sky-400" />}
          badge="FREE"
          title="Writing Library"
          meta={`${data.counts.writingPrompts} prompts · Tâche 1, 2 & 3`}
          description="Browse prompts by tâche and category, save bookmarks, and study example responses."
        />
        <ModuleCard
          href="/dashboard/unique"
          icon={<Layers className="h-5 w-5 text-amber-400" />}
          badge={data.userSummary.hasUniqueUnlock ? "UNLOCKED" : "8,000 XAF"}
          title="Unique Questions"
          meta={`${data.counts.uniqueQuestions} deduplicated items`}
          description="Lifetime, once unlocked. Drill non-repeated questions filtered by CEFR level (A1–C2)."
        />
        <ModuleCard
          href="/dashboard/speaking"
          icon={<Mic className="h-5 w-5 text-amber-400" />}
          badge={`${data.userSummary.aiCreditBalance} CREDITS`}
          title="AI Speaking Tutor"
          meta={`${data.counts.speakingPrompts} prompts · Tâche 1, 2 & 3`}
          description="Credits expire 12 months after purchase. New packs add a new batch and do not extend existing credits."
        />
      </div>

      {/* Per-module progress */}
      <section aria-labelledby="progress-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="progress-heading" className="text-base font-semibold">
              Your progress
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Scores are stored when you complete a test. CEFR bands are
              advisory.
            </p>
          </div>
          <Link
            href="/dashboard/progress"
            className="shrink-0 text-xs font-semibold text-sky-400 hover:underline"
          >
            All attempts
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <ModuleProgressCard progress={progress.modules.listening} />
          <ModuleProgressCard progress={progress.modules.reading} />
          <WritingProgressCard progress={progress.modules.writing} />
        </div>
      </section>

      {/* Recent practice */}
      <section aria-labelledby="recent-heading" className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <h2 id="recent-heading" className="text-base font-semibold">
            Recent practice
          </h2>
          <Link
            href="/dashboard/progress"
            className="shrink-0 text-xs font-semibold text-sky-400 hover:underline"
          >
            View all
          </Link>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-1">
          {progress.recentAttempts.length > 0 ? (
            <AttemptList attempts={progress.recentAttempts} />
          ) : (
            <div className="py-4">
              <AttemptsEmptyState
                unavailable={progress.dataSource === "unavailable"}
              />
            </div>
          )}
        </div>
      </section>

      {/* Sample Catalog Preview */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-semibold">Available Starter Tests (Safe Server Summary)</h2>
        <div className="mt-4 divide-y divide-[var(--border-subtle)]">
          {data.featuredTests.map((test) => (
            <div
              key={test.id}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-medium">{test.title}</p>
                <p className="font-mono text-xs text-[var(--text-secondary)]">
                  {test.module.toUpperCase()} · {test.questionCount} questions
                  {test.isGuestEligible ? " · Guest eligible" : ""}
                </p>
              </div>
              <Link
                href={`/dashboard/${test.module}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
              >
                Open module <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
        {label}
      </p>
      <p className="mt-1.5 text-xl font-semibold">{value}</p>
      {hint ? (
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{hint}</p>
      ) : null}
    </div>
  );
}

function ModuleCard({
  href,
  icon,
  badge,
  title,
  meta,
  description,
}: {
  href: string;
  icon: React.ReactNode;
  badge: string;
  title: string;
  meta: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition hover:border-sky-500/40"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)]">
          {icon}
        </span>
        <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
          {badge}
        </span>
      </div>
      <h2 className="mt-4 text-lg font-semibold group-hover:text-sky-400">{title}</h2>
      <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">{meta}</p>
      <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
    </Link>
  );
}
