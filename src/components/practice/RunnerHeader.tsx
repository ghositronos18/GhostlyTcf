"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { AttemptView } from "@/lib/attempts/schemas";

interface RunnerHeaderProps {
  view: AttemptView;
  backHref: string;
  backLabel: string;
}

/** Shared attempt header: back link, test title, version and status. */
export function RunnerHeader({ view, backHref, backLabel }: RunnerHeaderProps) {
  return (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {backLabel}
        </Link>
        <h1 className="mt-1 font-serif text-2xl font-semibold">
          {view.test.title}
        </h1>
        <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
          Test {view.test.testNumber} · {view.attempt.contentVersion} ·{" "}
          {view.attempt.status === "completed" ? "Completed" : "In progress"}
        </p>
      </div>
    </div>
  );
}
