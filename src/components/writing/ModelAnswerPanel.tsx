"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { GuestGateModal } from "@/components/practice/GuestGateModal";

import {
  WritingClientError,
  describeWritingError,
  fetchModelAnswer,
} from "@/lib/writing/client";

type Status = "idle" | "loading" | "ready" | "error";

/**
 * On-demand model answer reveal.
 *
 * The answer is never part of the page payload: it is fetched from the
 * authenticated endpoint the first time the learner asks for it, then cached in
 * component state so hiding/showing again costs no network round-trip.
 *
 * The revealed text is framed as a LEARNING EXAMPLE with an explicit
 * "not an official TCF Canada model answer" disclaimer, so it cannot be
 * mistaken for a graded reference answer.
 */
export function ModelAnswerPanel({ promptId }: { promptId: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [answer, setAnswer] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gateOpen, setGateOpen] = useState(false);

  async function load() {
    if (status === "loading") return;
    setError(null);
    setStatus("loading");

    try {
      const result = await fetchModelAnswer(promptId);
      setAnswer(result.modelAnswerFr);
      setStatus("ready");
      setOpen(true);
    } catch (cause) {
      setStatus("error");
      if (cause instanceof WritingClientError && cause.status === 403) {
        setGateOpen(true);
        setError(null);
        return;
      }
      setError(
        cause instanceof WritingClientError
          ? describeWritingError(cause)
          : "Could not load the model answer. Please try again.",
      );
    }
  }

  function handleToggle() {
    if (status === "ready") {
      setOpen((current) => !current);
      return;
    }
    void load();
  }

  const busy = status === "loading";
  const label =
    status === "error"
      ? "Retry"
      : status === "ready"
        ? open
          ? "Hide model answer"
          : "Show model answer"
        : "Reveal model answer";
  const Icon = status === "ready" && open ? EyeOff : Eye;

  return (
    <>
    <GuestGateModal open={gateOpen} onClose={() => setGateOpen(false)} />
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="model-answer-heading" className="text-base font-semibold">
            Model answer
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Compare your own version with a written example. Try drafting first —
            the answer is hidden until you ask for it.
          </p>
        </div>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={status === "ready" ? open : false}
          aria-controls="model-answer-panel"
          aria-busy={busy}
          aria-disabled={busy}
          className="inline-flex items-center gap-2 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-semibold text-sky-400 transition hover:bg-sky-500/20 aria-disabled:cursor-not-allowed aria-disabled:opacity-70"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Icon className="h-4 w-4" aria-hidden="true" />
          )}
          {busy ? "Loading…" : label}
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {status === "ready" && open && answer ? (
        <div
          id="model-answer-panel"
          role="region"
          aria-labelledby="model-answer-heading"
          className="mt-5 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-amber-400">
              Learning example
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              This is a learning example written for practice — not an official
              TCF Canada model answer or a guaranteed response.
            </span>
          </div>
          <p
            lang="fr"
            className="max-w-[65ch] whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]"
          >
            {answer}
          </p>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            This example is provided by GhostlyTCF for study purposes only. It has
            not been graded and is not endorsed by the TCF Canada or its
            administrators.
          </p>
        </div>
      ) : null}
    </section>
    </>
  );
}
