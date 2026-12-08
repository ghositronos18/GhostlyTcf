"use client";

import { useRef } from "react";
import type { KeyboardEvent, Ref } from "react";
import type { PublicQuestion } from "@/lib/content/public";
import { Check, Loader2 } from "lucide-react";

interface QuestionCardProps {
  question: PublicQuestion;
  selectedOptionId: string | null;
  /** True once this question's first answer is stored. */
  locked: boolean;
  submitting: boolean;
  offline: boolean;
  onSelect: (optionId: string) => void;
  onSubmit: () => void;
  /** Focus target used by the runner after question navigation. */
  headingRef?: Ref<HTMLHeadingElement>;
}

export function QuestionCard({
  question,
  selectedOptionId,
  locked,
  submitting,
  offline,
  onSelect,
  onSubmit,
  headingRef,
}: QuestionCardProps) {
  const submitDisabled = locked || submitting || offline || !selectedOptionId;
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  /**
   * ARIA radiogroup keyboard pattern: arrows wrap, Home/End jump, and moving
   * focus also selects (matching native radio group behaviour).
   */
  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (locked || submitting) return;

    const lastIndex = question.options.length - 1;
    let nextIndex: number | null = null;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        nextIndex = index === lastIndex ? 0 : index + 1;
        break;
      case "ArrowUp":
      case "ArrowLeft":
        nextIndex = index === 0 ? lastIndex : index - 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = lastIndex;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextOption = question.options[nextIndex];
    if (!nextOption) return;
    onSelect(nextOption.id);
    optionRefs.current[nextIndex]?.focus();
  };

  // Roving tabindex: only one option is in the tab order at a time.
  const selectedIndex = selectedOptionId
    ? question.options.findIndex((option) => option.id === selectedOptionId)
    : 0;
  const tabbableIndex = selectedIndex >= 0 ? selectedIndex : 0;

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Question {question.questionNumber}
        </p>
        <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
          {question.cefrLevel}
        </span>
      </div>

      <h2
        ref={headingRef}
        tabIndex={-1}
        className="mt-3 text-lg leading-relaxed font-medium focus:outline-none"
      >
        {question.promptText}
      </h2>

      {question.passageText ? (
        <p className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
          {question.passageText}
        </p>
      ) : null}

      <div
        role="radiogroup"
        aria-label={`Answer choices for question ${question.questionNumber}`}
        className="mt-5 space-y-2.5"
      >
        {question.options.map((option, index) => {
          const selected = selectedOptionId === option.id;
          return (
            <button
              key={option.id}
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={index === tabbableIndex ? 0 : -1}
              disabled={locked || submitting}
              onClick={() => onSelect(option.id)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
              className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm transition ${
                selected
                  ? "border-sky-500/60 bg-sky-500/10"
                  : "border-[var(--border-subtle)] hover:border-sky-500/40 hover:bg-[var(--bg-elevated)]/50"
              } ${locked ? "cursor-default opacity-90" : ""}`}
            >
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs ${
                  selected
                    ? "bg-sky-500/20 text-sky-400"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
                aria-hidden="true"
              >
                {option.id || String.fromCharCode(65 + index)}
              </span>
              <span className="leading-relaxed">{option.text}</span>
              {selected ? (
                <Check className="ml-auto h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>

      {locked ? (
        <p className="mt-4 text-xs text-[var(--text-secondary)]">
          Your first answer is locked in. Review the explanation below.
        </p>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSubmit}
            disabled={submitDisabled}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {submitting ? "Checking…" : "Check answer"}
          </button>
          {offline ? (
            <span className="text-xs text-rose-400">
              You are offline — reconnect to check your answer.
            </span>
          ) : !selectedOptionId ? (
            <span className="text-xs text-[var(--text-secondary)]">
              Select an option first.
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
