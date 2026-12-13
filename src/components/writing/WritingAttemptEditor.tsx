"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye, Loader2, Save, Send } from "lucide-react";

import { ErrorBanner } from "@/components/practice/ErrorBanner";
import {
  WritingAttemptClientError,
  describeWritingAttemptError,
  fetchWritingAttemptModelAnswer,
  saveWritingDraftRequest,
  startWritingAttemptRequest,
  submitWritingAttemptRequest,
} from "@/lib/writing-attempts/client";
import type { WritingAttemptView } from "@/lib/writing-attempts/schemas";
import { countWords } from "@/lib/writing-attempts/words";

/**
 * Draft → submit → review editor.
 *
 * The learner's own text is the only thing editable. After submit the textarea
 * is read-only and the model answer is fetched on demand from the gated route,
 * then shown side-by-side, clearly labelled as a learning example. There is no
 * auto-scoring, grading, or AI feedback here.
 */
export function WritingAttemptEditor({
  promptId,
  minWords,
  maxWords,
  signedIn,
}: {
  promptId: string;
  minWords: number;
  maxWords: number;
  signedIn: boolean;
}) {
  const [view, setView] = useState<WritingAttemptView | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(signedIn);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modelAnswer, setModelAnswer] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!signedIn) return;

    let active = true;
    setLoading(true);
    setError(null);

    startWritingAttemptRequest(promptId)
      .then((result) => {
        if (!active) return;
        setView(result);
        setDraft(result.review.answerText);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(describe(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [promptId, signedIn, reloadToken]);

  const wordCount = countWords(draft);
  const submitted = view?.attempt.status === "submitted";
  const busy = saving || submitting;

  async function handleSave() {
    if (!view || busy || submitted) return;

    setSaving(true);
    setError(null);
    try {
      const saved = await saveWritingDraftRequest(view.attempt.id, draft);
      setView(saved);
      setDraft(saved.review.answerText);
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    if (!view || busy || submitted) return;
    if (wordCount === 0) {
      setError("Write an answer before submitting.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // Persist the on-screen text first so submit locks exactly what is visible.
      if (draft !== view.review.answerText) {
        const saved = await saveWritingDraftRequest(view.attempt.id, draft);
        setView(saved);
      }
      const locked = await submitWritingAttemptRequest(view.attempt.id);
      setView(locked);
      setDraft(locked.review.answerText);
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoadModelAnswer() {
    if (!view || modelLoading) return;

    setModelLoading(true);
    setModelError(null);
    try {
      const result = await fetchWritingAttemptModelAnswer(view.attempt.id);
      setModelAnswer(result.modelAnswerFr);
    } catch (cause) {
      setModelError(describe(cause));
    } finally {
      setModelLoading(false);
    }
  }

  if (!signedIn) {
    return (
      <section
        aria-labelledby="writing-editor-heading"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <h2 id="writing-editor-heading" className="text-base font-semibold">
          Your response
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          Sign in to save a draft, submit your response, and compare it with a
          learning example.
        </p>
        <Link
          href={`/signin?next=${encodeURIComponent(`/dashboard/writing/${promptId}`)}`}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-semibold text-sky-400 transition hover:bg-sky-500/20"
        >
          Sign in to practice
        </Link>
      </section>
    );
  }

  if (loading) {
    return (
      <section
        aria-busy="true"
        aria-labelledby="writing-editor-heading"
        className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <h2 id="writing-editor-heading" className="text-base font-semibold">
          Loading your attempt…
        </h2>
      </section>
    );
  }

  if (!view) {
    return (
      <section
        aria-labelledby="writing-editor-heading"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <h2 id="writing-editor-heading" className="text-base font-semibold">
          Your response
        </h2>
        {error ? (
          <div className="mt-3">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setReloadToken((token) => token + 1)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-semibold text-sky-400 transition hover:bg-sky-500/20"
        >
          Try again
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="writing-editor-heading"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="writing-editor-heading" className="text-base font-semibold">
            Your response
          </h2>
          <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {submitted ? "Submitted" : "Draft"}
          </span>
        </div>

        <p
          className="mt-2 font-mono text-xs text-[var(--text-secondary)]"
          aria-live="polite"
        >
          Word count: {wordCount} · target {minWords}–{maxWords} words
        </p>

        <label htmlFor="writing-answer" className="sr-only">
          Your written response in French
        </label>
        <textarea
          id="writing-answer"
          lang="fr"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          readOnly={submitted}
          rows={12}
          placeholder="Write your response in French…"
          className="mt-3 w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 text-sm leading-relaxed text-[var(--text-primary)] focus:border-sky-500/60 focus:outline-none read-only:opacity-80"
        />

        {error ? (
          <div className="mt-3">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={busy || submitted}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] px-3.5 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)]/60 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            Save draft
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={busy || submitted || wordCount === 0}
            className="inline-flex items-center gap-2 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-semibold text-sky-400 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            Submit
          </button>
        </div>

        {submitted ? (
          <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            Submitted
            {view.attempt.submittedAt
              ? ` ${new Date(view.attempt.submittedAt).toLocaleString()}`
              : ""}
            . Your response is locked and can no longer be edited.
            <span className="mt-1 block">
              One submitted attempt per prompt for this version.
            </span>
          </p>
        ) : null}
      </section>

      {submitted ? (
        <section
          aria-labelledby="writing-review-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="writing-review-heading" className="text-base font-semibold">
                Review
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Compare your submitted response with a written example.
              </p>
            </div>
            {!modelAnswer ? (
              <button
                type="button"
                onClick={() => void handleLoadModelAnswer()}
                disabled={modelLoading}
                className="inline-flex items-center gap-2 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-sm font-semibold text-sky-400 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {modelLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
                {modelLoading ? "Loading…" : "View model answer"}
              </button>
            ) : null}
          </div>

          {modelError ? (
            <div className="mt-3">
              <ErrorBanner
                message={modelError}
                onDismiss={() => setModelError(null)}
              />
            </div>
          ) : null}

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
              <h3 className="text-sm font-semibold">Your answer</h3>
              <p
                lang="fr"
                className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]"
              >
                {view.review.answerText}
              </p>
            </article>

            {modelAnswer ? (
              <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">Model answer</h3>
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-400">
                    Learning example
                  </span>
                </div>
                <p
                  lang="fr"
                  className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]"
                >
                  {modelAnswer}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                  This example is provided by GhostlyTCF for study purposes only,
                  has not been graded, and is not an official TCF Canada model
                  answer.
                </p>
              </article>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                The model answer stays hidden until you ask for it, so you can
                compare it against your own submitted version.
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function describe(cause: unknown): string {
  return cause instanceof WritingAttemptClientError
    ? describeWritingAttemptError(cause)
    : "Something went wrong. Please try again.";
}
