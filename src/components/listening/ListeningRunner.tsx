"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { AudioPlayer } from "./AudioPlayer";
import { CompletionSummary } from "@/components/practice/CompletionSummary";
import { ErrorBanner } from "@/components/practice/ErrorBanner";
import { QuestionCard } from "@/components/practice/QuestionCard";
import { QuestionNavigator } from "@/components/practice/QuestionNavigator";
import { RevealPanel } from "@/components/practice/RevealPanel";
import { RunnerHeader } from "@/components/practice/RunnerHeader";
import { usePracticeAttempt } from "@/components/practice/usePracticeAttempt";
import { GuestGateModal } from "@/components/practice/GuestGateModal";
import { fetchListeningAudioUrl } from "@/lib/listening/client";

interface ListeningRunnerProps {
  testId: string;
  initialAttemptId: string | null;
}

export function ListeningRunner({
  testId,
  initialAttemptId,
}: ListeningRunnerProps) {
  const {
    view,
    currentQuestionId,
    currentIndex,
    currentQuestion,
    currentReveal,
    selectedOptionId,
    lastRevealedId,
    locked,
    questions,
    progress,
    navigatorItems,
    allAnswered,
    unansweredCount,
    loading,
    fatalError,
    error,
    resumedNotice,
    submitting,
    completing,
    retaking,
    offline,
    gateOpen,
    closeGate,
    questionHeadingRef,
    completionHeadingRef,
    selectOption,
    dismissError,
    submit,
    complete,
    retake,
    goToQuestion,
    move,
  } = usePracticeAttempt({ testId, initialAttemptId });

  // Recordings are private: the key alone renders "being prepared", and a
  // short-lived signed URL is fetched per question. The attempt id is what
  // proves this browser owns the audio, so it is part of the request.
  const attemptId = view?.attempt.id ?? null;
  const audioObjectKey = currentQuestion?.audioObjectKey ?? null;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    setAudioUrl(null);
    if (!attemptId || !audioObjectKey) return;

    let cancelled = false;
    fetchListeningAudioUrl(attemptId, audioObjectKey)
      .then((url) => {
        if (!cancelled) setAudioUrl(url);
      })
      .catch(() => {
        if (!cancelled) setAudioUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [attemptId, audioObjectKey]);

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
      <>
      <GuestGateModal open={gateOpen} onClose={closeGate} />
      <div className="space-y-5">
        <RunnerHeader view={view} backHref="/dashboard/listening" backLabel="Listening" />
        <CompletionSummary
          view={view}
          reveals={{}}
          retaking={retaking}
          onRetake={retake}
          headingRef={completionHeadingRef}
        />
      </div>
      </>
    );
  }

  return (
    <>
      <GuestGateModal open={gateOpen} onClose={closeGate} />
      <div className="space-y-5">
      <RunnerHeader view={view} backHref="/dashboard/listening" backLabel="Listening" />

      {resumedNotice ? (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-sm text-sky-300">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Resumed your saved attempt.
        </div>
      ) : null}

      {error ? (
        <ErrorBanner
          message={error.message}
          details={
            error.questionNumbers && error.questionNumbers.length > 0
              ? [`Unanswered: ${error.questionNumbers.join(", ")}.`]
              : undefined
          }
          onDismiss={dismissError}
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <AudioPlayer
            audioObjectKey={audioObjectKey}
            audioUrl={audioUrl}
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
                onSelect={selectOption}
                onSubmit={submit}
                headingRef={questionHeadingRef}
              />

              {currentReveal ? (
                <RevealPanel
                  question={currentQuestion}
                  reveal={currentReveal}
                  autoFocus={currentReveal.questionId === lastRevealedId}
                />
              ) : locked ? (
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
                        const nextId = questions.find(
                          (question) =>
                            question.id !== currentQuestion.id &&
                            !view.answers.some(
                              (answer) => answer.questionId === question.id,
                            ) &&
                            question.questionNumber >
                              currentQuestion.questionNumber,
                        );
                        const fallback = questions.find(
                          (question) =>
                            question.id !== currentQuestion.id &&
                            !view.answers.some(
                              (answer) => answer.questionId === question.id,
                            ),
                        );
                        const target = nextId ?? fallback;
                        if (target) goToQuestion(target.id);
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
                onClick={complete}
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
              onClick={complete}
              disabled={completing || offline}
              className="mt-2 w-full rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
            >
              {completing ? "Finishing…" : "Finish test"}
            </button>
          ) : null}
        </div>
      </div>
      </div>
    </>
  );
}
