import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, Lock } from "lucide-react";
import { getDashboardOverviewData } from "@/lib/content/loader";
import { SERVER_PAYMENT_CATALOG } from "@/lib/payments-catalog";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { DashboardBillingSection } from "@/components/payments/DashboardBillingSection";

export const dynamic = "force-dynamic";

export default async function UniqueQuestionsPage() {
  const { user } = await getAuthenticatedUser();
  const overview = await getDashboardOverviewData({
    userId: user?.id ?? null,
    userEmail: user?.email ?? null,
  });

  const unlocked = overview.userSummary.hasUniqueUnlock;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-mono text-xs text-amber-300">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Unique Questions Bank · {overview.counts.uniqueQuestions} items
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-semibold ${
              unlocked
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-slate-500/15 text-slate-300"
            }`}
          >
            {unlocked ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            {unlocked ? "Unlocked" : "Locked"}
          </span>
        </div>

        <h1 className="mt-4 font-serif text-3xl font-semibold">
          Unique Questions Bank
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
          Lifetime, once unlocked. Access deduplicated Listening and Reading
          questions with full French + English explanations.
        </p>

        {unlocked ? (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/dashboard/listening"
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              Open Listening <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard/reading"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold hover:border-sky-500/40"
            >
              Open Reading <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : null}
      </div>

      <DashboardBillingSection
        products={SERVER_PAYMENT_CATALOG}
        hasUniqueBank={unlocked}
        defaultProductId="unique_bank_unlock"
      />
    </div>
  );
}
