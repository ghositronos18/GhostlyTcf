"use client";

import { useEffect, useRef } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import type { PublicQuestion } from "@/lib/content/public";
import type { AnswerReveal } from "@/lib/attempts/schemas";
import { getOptionText } from "@/lib/attempts/ui-model";

interface RevealPanelProps {
  question: PublicQuestion;
  reveal: AnswerReveal;
  /** Move focus to the heading when this reveal first appears. */
  autoFocus?: boolean;
}

export function RevealPanel({ question, reveal, autoFocus = false }: RevealPanelProps) {
  const headingRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (autoFocus) headingRef.current?.focus();
  }, [autoFocus]);

  const chosen = getOptionText(question, reveal.selectedOptionId);
  const correct = getOptionText(question, reveal.correctOptionId);
  const distractors = question.options.filter(
    (option) =>
      option.id !== reveal.correctOptionId &&
      reveal.distractorExplanations?.[option.id],
  );

  return (
    <section
      aria-live="polite"
      className={`rounded-2xl border p-5 ${
        reveal.isCorrect
          ? "border-emerald-500/40 bg-emerald-500/5"
          : "border-rose-500/40 bg-rose-500/5"
      }`}
    >
      <p
        ref={headingRef}
        tabIndex={-1}
        className={`flex items-center gap-2 text-sm font-semibold outline-none ${
          reveal.isCorrect ? "text-emerald-400" : "text-rose-400"
        }`}
      >
        {reveal.isCorrect ? (
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        ) : (
          <XCircle className="h-4 w-4" aria-hidden="true" />
        )}
        {reveal.isCorrect ? "Correct" : "Not quite"}
      </p>

      <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Your answer
          </dt>
          <dd className="mt-0.5">
            {chosen ?? reveal.selectedOptionId}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Correct answer
          </dt>
          <dd className="mt-0.5 font-medium">{correct ?? reveal.correctOptionId}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
          Why
        </p>
        <p className="mt-1 text-sm leading-relaxed">{reveal.explanationEn}</p>
      </div>

      {distractors.length > 0 ? (
        <div className="mt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Other options
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {distractors.map((option) => (
              <li key={option.id} className="text-sm leading-relaxed">
                <span className="font-medium">{option.text}</span>
                <span className="text-[var(--text-secondary)]">
                  {" — "}
                  {reveal.distractorExplanations?.[option.id]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {reveal.transcriptFr ? (
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            French transcript
          </p>
          <p className="mt-1 text-sm leading-relaxed">
            {highlightKeySentence(reveal.transcriptFr, reveal.keySentence)}
          </p>
          {reveal.translationEn ? (
            <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {reveal.translationEn}
            </p>
          ) : null}
        </div>
      ) : null}

      {reveal.vocabulary && reveal.vocabulary.length > 0 ? (
        <div className="mt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Key vocabulary
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-2">
            {reveal.vocabulary.map((entry) => (
              <li
                key={entry.term}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs"
              >
                <span className="font-medium">{entry.term}</span>
                <span className="text-[var(--text-secondary)]">
                  {" — "}
                  {entry.meaning}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function highlightKeySentence(
  transcript: string,
  keySentence: string | null,
): React.ReactNode {
  if (!keySentence) return transcript;

  const start = transcript.indexOf(keySentence);
  if (start === -1) return transcript;

  const before = transcript.slice(0, start);
  const after = transcript.slice(start + keySentence.length);

  return (
    <>
      {before}
      <mark className="rounded bg-sky-500/20 px-0.5 text-[var(--text-primary)]">
        {keySentence}
      </mark>
      {after}
    </>
  );
}
