import { BookOpenText } from "lucide-react";
import {
  getPassageRangeLabel,
  type PassageGroup,
} from "@/lib/attempts/passage";

interface PassagePanelProps {
  group: PassageGroup;
  /** Extra layout classes: sticky/scroll behaviour depends on breakpoint. */
  className?: string;
}

/**
 * The passage pane.
 *
 * Reading is the one module whose stimulus is public before submission, so the
 * passage renders from the public DTO. The panel is a focusable region so
 * keyboard users can scroll a long passage without a mouse.
 */
export function PassagePanel({ group, className = "" }: PassagePanelProps) {
  const headingId = `passage-heading-${group.key}`;
  const rangeLabel = getPassageRangeLabel(group);

  return (
    <section
      id="reading-passage"
      aria-labelledby={headingId}
      tabIndex={0}
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={headingId}
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]"
        >
          <BookOpenText className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          Reading passage
        </h2>
        {rangeLabel ? (
          <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {rangeLabel}
          </span>
        ) : null}
      </div>

      <p className="mt-3 max-w-[65ch] whitespace-pre-line text-[15px] leading-7 text-[var(--text-primary)]">
        {group.passageText}
      </p>
    </section>
  );
}
