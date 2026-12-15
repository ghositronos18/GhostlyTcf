import { getDashboardOverviewData } from "@/lib/content/loader";
import { getPublishedSpeakingPrompts } from "@/lib/content/speaking";
import { SERVER_PAYMENT_CATALOG } from "@/lib/payments-catalog";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { SpeakingEvaluator } from "@/components/speaking/SpeakingEvaluator";

export const dynamic = "force-dynamic";

export default async function SpeakingPage() {
  const { user } = await getAuthenticatedUser();
  const [overview, speaking] = await Promise.all([
    getDashboardOverviewData({
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
    }),
    getPublishedSpeakingPrompts(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-amber-400">
          AI Speaking · Gemini Evaluation
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold">
          AI Speaking Tutor
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Credits expire 12 months after purchase. New packs add a new batch
          and do not extend existing credits.
        </p>
      </div>

      <SpeakingEvaluator
        prompts={speaking.prompts}
        initialCredits={overview.userSummary.aiCreditBalance}
        initialNextExpiry={overview.userSummary.nextExpiry}
        hasUniqueBank={overview.userSummary.hasUniqueUnlock}
        products={SERVER_PAYMENT_CATALOG}
      />
    </div>
  );
}
