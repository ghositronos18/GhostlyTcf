import Link from "next/link";
import {
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  Headphones,
  Layers,
  Mic,
  PenLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { getPublicOverviewCounts } from "@/lib/content/loader";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { GuestEntryButton } from "@/components/practice/GuestEntryButton";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ user, supabaseConfigured }, overview] = await Promise.all([
    getAuthenticatedUser(),
    getPublicOverviewCounts(),
  ]);

  const localPreviewMode = !supabaseConfigured;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SiteHeader
        isAuthenticated={Boolean(user)}
        localPreviewMode={localPreviewMode}
      />

      {localPreviewMode && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-300">
          Local Preview Mode active — reading fallback catalog from{" "}
          <code className="font-mono">/data/*.json</code> while{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> is a placeholder.
        </div>
      )}

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-medium text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              TCF Canada · Zero Mandatory Subscriptions
            </span>

            <h1 className="mt-5 font-serif text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
              Prepare for TCF Canada without monthly subscription pressure.
            </h1>

            <p className="mt-5 text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
              Try a practice session right away, then create a free account to unlock
              unlimited Listening, Reading, and Writing practice with post-answer
              transcripts, explanations, and cloud-synced progress.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                href={localPreviewMode || user ? "/dashboard" : "/signin"}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                {localPreviewMode
                  ? "Open Dashboard Preview"
                  : user
                    ? "Continue Practicing"
                    : "Create Free Account"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              {!user && !localPreviewMode ? <GuestEntryButton /> : null}
              <a
                href="#pricing"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] transition hover:border-sky-500/40"
              >
                See Transparent Pricing
              </a>
            </div>

            <dl className="mt-10 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-8 sm:grid-cols-4">
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  Listening Tests
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {overview.counts.listeningTests}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  Reading Tests
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {overview.counts.readingTests}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  Writing Prompts
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {overview.counts.writingPrompts}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  Speaking Prompts
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {overview.counts.speakingPrompts}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Features */}
        <section
          id="features"
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
                Core & Optional Modules
              </p>
              <h2 className="mt-2 font-serif text-3xl font-semibold">
                Built for serious preparation on mobile and slow connections.
              </h2>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <FeatureCard
                icon={<Headphones className="h-5 w-5 text-sky-400" />}
                badge="FREE ACCOUNT"
                badgeTone="emerald"
                title="Listening Practice"
                description="Variable playback speed (0.75x, 1x, 1.25x), French transcript, English translation, key sentence highlight, and distractor breakdown after you answer."
              />
              <FeatureCard
                icon={<BookOpenText className="h-5 w-5 text-sky-400" />}
                badge="FREE ACCOUNT"
                badgeTone="emerald"
                title="Reading Practice"
                description="Split-screen passage and questions on desktop, clean stacked layout on mobile, plus plain-English explanations and vocabulary."
              />
              <FeatureCard
                icon={<PenLine className="h-5 w-5 text-sky-400" />}
                badge="FREE ACCOUNT"
                badgeTone="emerald"
                title="Writing Library"
                description="Filterable Tâche 1, 2 & 3 prompts with word-count targets, useful phrases, guidance, bookmarks, and collapsible example responses."
              />
              <FeatureCard
                icon={<Layers className="h-5 w-5 text-amber-400" />}
                badge="ONE-TIME 3,000 XAF"
                badgeTone="amber"
                title="Unique Questions"
                description="Skip recycled exam questions. Drill only deduplicated questions filtered by CEFR level (A1–C2) with 3 free preview items per level."
              />
              <FeatureCard
                icon={<Mic className="h-5 w-5 text-amber-400" />}
                badge="PREPAID CREDITS"
                badgeTone="amber"
                title="AI Speaking Tutor"
                description="Timed Tâche 1–3 recordings with structured feedback on fluency, grammar, vocabulary, and task relevance. Educational estimate only."
              />
              <FeatureCard
                icon={<Sparkles className="h-5 w-5 text-emerald-400" />}
                badge="PWA READY"
                badgeTone="sky"
                title="Guest Trial & Sync"
                description="Try one full Listening or Reading session or three Writing prompts as a guest, then register free to merge and sync your progress."
              />
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-wider text-emerald-400">
              Honest Pricing
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold">
              Free core practice. Pay only if you want extras.
            </h2>
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              Supports MTN Mobile Money, Orange Money, and Visa/Mastercard in Cameroon (XAF).
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-6">
              <span className="font-mono text-xs font-medium text-emerald-400">
                CORE ACCESS
              </span>
              <h3 className="mt-2 text-xl font-semibold">Free Student Account</h3>
              <p className="mt-3 font-mono text-3xl font-bold">0 XAF</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Never expires · No recurring charges
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-[var(--text-secondary)]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Unlimited Listening & Reading practice
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Full transcripts & answer explanations
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Complete Writing library & cloud progress
                </li>
              </ul>
            </div>

            {overview.products.slice(0, 2).map((product) => (
              <div
                key={product.code}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
              >
                <span className="font-mono text-xs font-medium text-sky-400">
                  {product.productType === "entitlement" ? "ONE-TIME UNLOCK" : "PREPAID PACK"}
                </span>
                <h3 className="mt-2 text-xl font-semibold">{product.name}</h3>
                <p className="mt-3 font-mono text-3xl font-bold">
                  {product.amountMinor.toLocaleString("en-US")} {product.currency}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {product.productType === "entitlement"
                    ? "Permanent lifetime unlock"
                    : `${product.quantity ?? 5} AI Speaking evaluations`}
                </p>
                <p className="mt-5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {product.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Mission */}
        <section
          id="mission"
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 py-14"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="font-serif text-2xl font-semibold">Our Affordability Promise</h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Your learning history and progress are never deleted if you choose not to
              purchase optional features. GhostlyTCF is an independent educational study
              companion and is not affiliated with France Éducation International or official
              TCF examination centers.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

function FeatureCard({
  icon,
  badge,
  badgeTone,
  title,
  description,
}: {
  icon: React.ReactNode;
  badge: string;
  badgeTone: "emerald" | "amber" | "sky";
  title: string;
  description: string;
}) {
  const toneClasses =
    badgeTone === "emerald"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
      : badgeTone === "amber"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
        : "border-sky-500/30 bg-sky-500/10 text-sky-400";

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition hover:border-sky-500/40">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)]">
          {icon}
        </span>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${toneClasses}`}
        >
          {badge}
        </span>
      </div>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
    </div>
  );
}
