import Link from "next/link";
import { ArrowLeft, Construction } from "lucide-react";

interface ModulePlaceholderProps {
  title: string;
  phaseLabel: string;
  description: string;
}

export function ModulePlaceholder({
  title,
  phaseLabel,
  description,
}: ModulePlaceholderProps) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
      <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 font-mono text-xs text-sky-400">
        <Construction className="h-3.5 w-3.5" aria-hidden="true" />
        Scheduled for {phaseLabel}
      </div>
      <h1 className="mt-4 font-serif text-2xl font-semibold">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Dashboard Overview
      </Link>
    </div>
  );
}
