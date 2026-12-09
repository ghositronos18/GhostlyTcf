import Link from "next/link";
import { ArrowRight, BookOpenText, ListChecks, ScrollText } from "lucide-react";
import { getPublishedTestsForModule } from "@/lib/content/loader";

export const dynamic = "force-dynamic";

export default async function ReadingLandingPage() {
  const { dataSource, contentVersion, tests } =
    await getPublishedTestsForModule("reading");

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
            Reading Practice · {contentVersion}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold">
            Read closely, answer with confidence
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            The passage stays beside the question so you can re-read while you
            decide. Check an answer to reveal why each choice is right or wrong,
            with vocabulary notes where they help. Free, forever.
          </p>
        </div>
        <span className="w-fit rounded-full border border-[var(--border-subtle)] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
          Source: {dataSource}
        </span>
      </div>

      <section aria-labelledby="available-tests" className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="available-tests" className="text-base font-semibold">
            Available tests
          </h2>
          <span className="font-mono text-xs text-[var(--text-secondary)]">
            {tests.length} {tests.length === 1 ? "test" : "tests"}
          </span>
        </div>

        {tests.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
            <BookOpenText
              className="mx-auto h-6 w-6 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-medium">No published tests yet</p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Reading tests appear here once content is published.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {tests.map((test) => (
              <Link
                key={test.id}
                href={`/dashboard/reading/${test.id}`}
                className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition hover:border-sky-500/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)]">
                    <BookOpenText
                      className="h-5 w-5 text-sky-400"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {test.isGuestEligible ? "GUEST ELIGIBLE" : "FREE"}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold group-hover:text-sky-400">
                  {test.title}
                </h3>
                <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                  Test {test.testNumber} · {test.questionCount}{" "}
                  {test.questionCount === 1 ? "question" : "questions"}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-400">
                  Start or resume
                  <ArrowRight
                    className="h-4 w-4 transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="how-it-works"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <h2 id="how-it-works" className="text-base font-semibold">
          How it works
        </h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          <HowItWorksItem
            icon={<ScrollText className="h-4 w-4 text-sky-400" aria-hidden="true" />}
            title="Read"
            description="The passage sits beside the question on desktop and above it on mobile, so you can check a detail without losing your place."
          />
          <HowItWorksItem
            icon={<ListChecks className="h-4 w-4 text-sky-400" aria-hidden="true" />}
            title="Answer & reveal"
            description="Pick an option, check it, and immediately see why each choice is right or wrong."
          />
          <HowItWorksItem
            icon={<ArrowRight className="h-4 w-4 text-sky-400" aria-hidden="true" />}
            title="Finish"
            description="See your score and an advisory CEFR estimate — not an official TCF Canada level."
          />
        </ol>
      </section>
    </div>
  );
}

function HowItWorksItem({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <li className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-surface)]">
        {icon}
      </span>
      <p className="mt-2.5 text-sm font-semibold">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
    </li>
  );
}
