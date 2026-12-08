"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import type { AttemptAnswer, AttemptView } from "@/lib/attempts/schemas";
import {
  AttemptClientError,
  completeAttemptRequest,
  describeAttemptError,
  getAttemptRequest,
  startAttemptRequest,
  submitAnswerRequest,
} from "@/lib/attempts/client";
import {
  canCompleteAttempt,
  getNextUnansweredQuestionId,
  getNavigatorItems,
  getProgress,
  getReveal,
  getSelectedOptionId,
  isQuestionAnswered,
  mergeReveal,
  revealsFromReview,
  type ReviewReveals,
} from "@/lib/attempts/ui-model";
import { AudioPlayer } from "./AudioPlayer";
import { CompletionSummary } from "./CompletionSummary";
import { QuestionCard } from "./QuestionCard";
import { QuestionNavigator } from "./QuestionNavigator";
import { RevealPanel } from "./RevealPanel";

interface ListeningRunnerProps {
  testId: string;
  initialAttemptId: string | null;
}

interface RunnerError {
  code: string;
  message: string;
  questionNumbers?: number[];
}

export function ListeningRunner({
  testId,
  initialAttemptId,
}: ListeningRunnerProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [view, setView] = useState<AttemptView | null>(null);
  const [reveals, setReveals] = useState<ReviewReveals>({});
  const [currentQuestionId, setCurrentQuestionId] = useState<string | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [lastRevealedId, setLastRevealedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [error, setError] = useState<RunnerError | null>(null);
  const [resumedNotice, setResumedNotice] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [offline, setOffline] = useState(false);

  const questionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const completionHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const bootstrappedRef = useRef(false);
  const attemptIdRef = useRef<string | null>(null);

  const redirectToSignIn = useCallback(() => {
    const next = encodeURIComponent(pathname || "/dashboard/listening");
    router.replace(`/signin?next=${next}`);
  }, [pathname, router]);

  /** Keep `?attempt=` in sync so a refresh resumes the same attempt. */
  const syncAttemptUrl = useCallback(
    (attemptId: string) => {
      router.replace(
        `${pathname || "/dashboard/listening"}?attempt=${encodeURIComponent(attemptId)}`,
        { scroll: false },
      );
    },
    [pathname, router],
  );

  const applyView = useCallback((next: AttemptView) => {
    attemptIdRef.current = next.attempt.id;
    setView(next);
    setReveals(revealsFromReview(next.review));
    const firstUnanswered = getNextUnansweredQuestionId(next);
    const firstQuestion = next.test.questions[0] ?? null;
    const targetId = firstUnanswered ?? firstQuestion?.id ?? null;
    setCurrentQuestionId(targetId);
    setSelectedOptionId(
      targetId ? getSelectedOptionId(next, targetId) : null,
    );
    setLastRevealedId(null);
    setResumedNotice(next.resumed && next.attempt.status === "in_progress");
    setError(null);
  }, []);

  const handleApiError = useCallback(
    (caught: unknown) => {
      if (!(caught instanceof AttemptClientError)) {
        setError({
          code: "internal_error",
          message: "Something went wrong. Please try again.",
        });
        return;
      }

      if (caught.status === 401) {
        redirectToSignIn();
        return;
      }

      if (caught.code === "attempt_completed") {
        const attemptId = attemptIdRef.current;
        if (attemptId) {
          void getAttemptRequest(attemptId)
            .then(applyView)
            .catch(() => {
              setError({
                code: caught.code,
                message: describeAttemptError(caught),
              });
            });
        }
        setError({
          code: caught.code,
          message: describeAttemptError(caught),
        });
        return;
      }

      setError({
        code: caught.code,
        message: describeAttemptError(caught),
        questionNumbers:
          caught.code === "unanswered_questions"
            ? readQuestionNumbers(caught.details)
            : undefined,
      });
    },
    [applyView, redirectToSignIn],
  );

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    setOffline(typeof navigator !== "undefined" && !navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    let cancelled = false;

    async function bootstrap() {
      try {
        const next = initialAttemptId
          ? await getAttemptRequest(initialAttemptId)
          : await startAttemptRequest(testId);
        if (cancelled) return;
        applyView(next);
        // GET on an in-progress attempt is always a resume; make that visible.
        if (initialAttemptId && next.attempt.status === "in_progress") {
          setResumedNotice(true);
        }
        if (next.attempt.id !== initialAttemptId) {
          syncAttemptUrl(next.attempt.id);
        }
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof AttemptClientError && caught.status === 401) {
          redirectToSignIn();
          return;
        }
        if (
          caught instanceof AttemptClientError &&
          (caught.code === "test_not_found" ||
            caught.code === "attempt_not_found" ||
            caught.code === "attempt_content_unavailable")
        ) {
          setFatalError(describeAttemptError(caught));
          return;
        }
        handleApiError(caught);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyView, handleApiError, initialAttemptId, redirectToSignIn, syncAttemptUrl, testId]);

  useEffect(() => {
    if (!view || !currentQuestionId) return;
    setSelectedOptionId(getSelectedOptionId(view, currentQuestionId));
  }, [currentQuestionId, view]);

  const questions = view?.test.questions ?? [];
  const currentIndex = questions.findIndex(
    (question) => question.id === currentQuestionId,
  );
  const currentQuestion = currentIndex >= 0 ? questions[currentIndex] : null;
  const currentReveal = currentQuestionId
    ? getReveal(reveals, currentQuestionId)
    : null;
  const answered = view && currentQuestionId
    ? isQuestionAnswered(view, currentQuestionId)
    : false;
  const locked = Boolean(currentReveal) || answered;

  /** Keyboard focus lands on the new question heading after navigation. */
  const focusQuestionHeading = useCallback(() => {
    requestAnimationFrame(() => questionHeadingRef.current?.focus());
  }, []);

  const focusCompletionHeading = useCallback(() => {
    requestAnimationFrame(() => completionHeadingRef.current?.focus());
  }, []);

  async function handleSubmit() {
    if (!view || !currentQuestion || !selectedOptionId || locked) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitAnswerRequest(
        view.attempt.id,
        currentQuestion.id,
        selectedOptionId,
      );
      setReveals((previous) => mergeReveal(previous, result.answer));
      setLastRevealedId(result.answer.questionId);
      setView((previous) =>
        previous
          ? {
              ...previous,
              attempt: result.attempt,
              answers: upsertAnswer(previous.answers, result.answer),
            }
          : previous,
      );
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleComplete() {
    if (!view) return;
    if (!canCompleteAttempt(view)) {
      setError({
        code: "unanswered_questions",
        message: "Answer every question before finishing.",
        questionNumbers: view.test.questions
          .filter((question) => !isQuestionAnswered(view, question.id))
          .map((question) => question.questionNumber),
      });
      return;
    }

    setCompleting(true);
    setError(null);
    try {
      const completed = await completeAttemptRequest(view.attempt.id);
      setView(completed);
      setReveals(revealsFromReview(completed.review));
      focusCompletionHeading();
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setCompleting(false);
    }
  }

  async function handleRetake() {
    setRetaking(true);
    setError(null);
    try {
      const fresh = await startAttemptRequest(testId);
      applyView(fresh);
      syncAttemptUrl(fresh.attempt.id);
      focusQuestionHeading();
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setRetaking(false);
    }
  }

  function goToQuestion(questionId: string) {
    setLastRevealedId(null);
    setCurrentQuestionId(questionId);
    focusQuestionHeading();
  }

  function move(offset: number) {
    const next = questions[currentIndex + offset];
    if (next) {
      setLastRevealedId(null);
      setCurrentQuestionId(next.id);
      focusQuestionHeading();
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
        <p className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Preparing your test…
        </p>
      </div>
    );
  }

  if (fatalError) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
        <AlertTriangle className="h-6 w-6 text-amber-400" aria-hidden="true" />
        <h1 className="mt-3 font-serif text-xl font-semibold">
          This test could not be opened
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{fatalError}</p>
        <Link
          href="/dashboard/listening"
          className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Listening
        </Link>
      </div>
    );
  }

  if (!view) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
        <p className="text-sm text-[var(--text-secondary)]">
          The attempt could not be loaded.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Reload
        </button>
      </div>
    );
  }

  if (view.attempt.status === "completed") {
    return (
      <div className="space-y-5">
        <RunnerHeader view={view} />
        <CompletionSummary
          view={view}
          reveals={reveals}
          retaking={retaking}
          onRetake={handleRetake}
          headingRef={completionHeadingRef}
        />
      </div>
    );
  }

  const progress = getProgress(view);
  const navigatorItems = getNavigatorItems(view);
  const allAnswered = canCompleteAttempt(view);
  const unansweredCount = progress.total - progress.answered;

  return (
    <div className="space-y-5">
      <RunnerHeader view={view} />

      {resumedNotice ? (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-sm text-sky-300">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Resumed your saved attempt.
        </div>
      ) : null}

      {error ? <ErrorBanner error={error} onDismiss={() => setError(null)} /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <AudioPlayer
            audioObjectKey={currentQuestion?.audioObjectKey ?? null}
            title={`Question ${currentQuestion?.questionNumber ?? ""} audio`}
          />

          {currentQuestion ? (
            <>
              <QuestionCard
                question={currentQuestion}
                selectedOptionId={selectedOptionId}
                locked={locked}
                submitting={submitting}
                offline={offline}
                onSelect={setSelectedOptionId}
                onSubmit={handleSubmit}
                headingRef={questionHeadingRef}
              />

              {currentReveal ? (
                <RevealPanel
                  question={currentQuestion}
                  reveal={currentReveal}
                  autoFocus={currentReveal.questionId === lastRevealedId}
                />
              ) : answered ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 text-sm text-[var(--text-secondary)]">
                  Your answer is saved. Explanations are revealed when you check
                  the answer in this session, or in the full review after
                  finishing.
                </div>
              ) : null}

              {currentReveal ? (
                <div className="flex flex-wrap gap-3">
                  {currentIndex < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => move(1)}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
                    >
                      Next question
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                  {!allAnswered ? (
                    <button
                      type="button"
                      onClick={() => {
                        const nextId = getNextUnansweredQuestionId(
                          view,
                          currentQuestion.id,
                        );
                        if (nextId) {
                          setCurrentQuestionId(nextId);
                          focusQuestionHeading();
                        }
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium transition hover:border-sky-500/40"
                    >
                      Next unanswered
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              This test has no questions.
            </p>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-20 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <QuestionNavigator
              items={navigatorItems}
              currentQuestionId={currentQuestionId}
              progress={progress}
              onSelect={goToQuestion}
            />

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={handleComplete}
                disabled={!allAnswered || completing || offline}
                className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {completing ? "Finishing…" : "Finish test"}
              </button>
              <p className="mt-2 text-center text-xs text-[var(--text-secondary)]">
                {allAnswered
                  ? "All questions answered."
                  : `${unansweredCount} unanswered`}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile controls */}
      <div className="sticky bottom-4 z-10 lg:hidden">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-3 shadow-lg backdrop-blur">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={currentIndex <= 0}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] disabled:opacity-40"
              aria-label="Previous question"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              Q {currentIndex + 1} / {questions.length} · {progress.answered}{" "}
              answered
            </p>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={currentIndex >= questions.length - 1}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] disabled:opacity-40"
              aria-label="Next question"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {allAnswered ? (
            <button
              type="button"
              onClick={handleComplete}
              disabled={completing || offline}
              className="mt-2 w-full rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
            >
              {completing ? "Finishing…" : "Finish test"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function RunnerHeader({ view }: { view: AttemptView }) {
  return (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <Link
          href="/dashboard/listening"
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Listening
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

function ErrorBanner({
  error,
  onDismiss,
}: {
  error: RunnerError;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 sm:flex-row sm:items-center sm:justify-between"
    >
      <span>
        {error.message}
        {error.questionNumbers && error.questionNumbers.length > 0
          ? ` Unanswered: ${error.questionNumbers.join(", ")}.`
          : ""}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="self-start text-xs font-semibold uppercase tracking-wider hover:underline sm:self-auto"
      >
        Dismiss
      </button>
    </div>
  );
}

function upsertAnswer(
  answers: AttemptAnswer[],
  reveal: { questionId: string; selectedOptionId: string },
): AttemptAnswer[] {
  if (answers.some((answer) => answer.questionId === reveal.questionId)) {
    return answers;
  }
  return [
    ...answers,
    {
      questionId: reveal.questionId,
      selectedOptionId: reveal.selectedOptionId,
      answeredAt: new Date().toISOString(),
    },
  ];
}

function readQuestionNumbers(details: unknown): number[] {
  if (details && typeof details === "object" && "questionNumbers" in details) {
    const value = (details as { questionNumbers?: unknown }).questionNumbers;
    if (Array.isArray(value)) {
      return value.filter((entry): entry is number => typeof entry === "number");
    }
  }
  return [];
}
