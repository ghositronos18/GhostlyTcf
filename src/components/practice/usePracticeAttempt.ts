"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PublicQuestion } from "@/lib/content/public";
import type {
  AnswerReveal,
  AttemptAnswer,
  AttemptView,
} from "@/lib/attempts/schemas";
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
  getNavigatorItems,
  getNextUnansweredQuestionId,
  getProgress,
  getReveal,
  getSelectedOptionId,
  isQuestionAnswered,
  mergeReveal,
  revealsFromReview,
  type AttemptProgress,
  type NavigatorItem,
  type ReviewReveals,
} from "@/lib/attempts/ui-model";

/**
 * Shared attempt state machine for Listening and Reading runners.
 *
 * The hook owns start/resume → submit → complete → retake, error mapping,
 * offline detection, the `?attempt=` URL sync, and the focus targets. Runners
 * own only their module-specific markup, so both modules exercise the exact
 * same lifecycle code.
 */

export interface PracticeAttemptError {
  code: string;
  message: string;
  questionNumbers?: number[];
}

export interface PracticeAttemptOptions {
  testId: string;
  initialAttemptId: string | null;
  /** Fallback route for 401 redirects when `usePathname()` is unavailable. */
  fallbackPath?: string;
}

export interface PracticeAttempt {
  view: AttemptView | null;
  reveals: ReviewReveals;
  questions: PublicQuestion[];
  currentQuestionId: string | null;
  currentIndex: number;
  currentQuestion: PublicQuestion | null;
  currentReveal: AnswerReveal | null;
  selectedOptionId: string | null;
  lastRevealedId: string | null;
  answered: boolean;
  locked: boolean;
  progress: AttemptProgress;
  navigatorItems: NavigatorItem[];
  allAnswered: boolean;
  unansweredCount: number;

  loading: boolean;
  fatalError: string | null;
  error: PracticeAttemptError | null;
  resumedNotice: boolean;
  submitting: boolean;
  completing: boolean;
  retaking: boolean;
  offline: boolean;
  gateOpen: boolean;
  closeGate: () => void;

  questionHeadingRef: RefObject<HTMLHeadingElement | null>;
  completionHeadingRef: RefObject<HTMLHeadingElement | null>;

  selectOption: (optionId: string) => void;
  dismissError: () => void;
  submit: () => Promise<void>;
  complete: () => Promise<void>;
  retake: () => Promise<void>;
  goToQuestion: (questionId: string) => void;
  move: (offset: number) => void;
}

export function usePracticeAttempt({
  testId,
  initialAttemptId,
  fallbackPath = "/dashboard",
}: PracticeAttemptOptions): PracticeAttempt {
  const router = useRouter();
  const pathname = usePathname();

  const [view, setView] = useState<AttemptView | null>(null);
  const [reveals, setReveals] = useState<ReviewReveals>({});
  const [currentQuestionId, setCurrentQuestionId] = useState<string | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [lastRevealedId, setLastRevealedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [error, setError] = useState<PracticeAttemptError | null>(null);
  const [resumedNotice, setResumedNotice] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [gateOpen, setGateOpen] = useState(false);

  const questionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const completionHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const bootstrappedRef = useRef(false);
  const attemptIdRef = useRef<string | null>(null);

  const redirectToSignIn = useCallback(() => {
    const next = encodeURIComponent(pathname || fallbackPath);
    router.replace(`/signin?next=${next}`);
  }, [fallbackPath, pathname, router]);

  /** Keep `?attempt=` in sync so a refresh resumes the same attempt. */
  const syncAttemptUrl = useCallback(
    (attemptId: string) => {
      router.replace(
        `${pathname || fallbackPath}?attempt=${encodeURIComponent(attemptId)}`,
        { scroll: false },
      );
    },
    [fallbackPath, pathname, router],
  );

  const applyView = useCallback((next: AttemptView) => {
    attemptIdRef.current = next.attempt.id;
    setView(next);
    setReveals(revealsFromReview(next.review));
    const firstUnanswered = getNextUnansweredQuestionId(next);
    const firstQuestion = next.test.questions[0] ?? null;
    const targetId = firstUnanswered ?? firstQuestion?.id ?? null;
    setCurrentQuestionId(targetId);
    setSelectedOptionId(targetId ? getSelectedOptionId(next, targetId) : null);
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
      if (caught.status === 403 && caught.code === "trial_limit_reached") {
        setGateOpen(true);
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
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    // `bootstrappedRef` makes this a one-shot bootstrap. It must not be paired
    // with a cleanup that cancels the request: React StrictMode runs effects
    // mount → cleanup → mount in development, so a cancelled first run would
    // be discarded and the guarded second run would never start, leaving the
    // runner stuck on its loading state forever.
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    async function bootstrap() {
      try {
        const next = initialAttemptId
          ? await getAttemptRequest(initialAttemptId)
          : await startAttemptRequest(testId);
        applyView(next);
        // GET on an in-progress attempt is always a resume; make that visible.
        if (initialAttemptId && next.attempt.status === "in_progress") {
          setResumedNotice(true);
        }
        if (next.attempt.id !== initialAttemptId) {
          syncAttemptUrl(next.attempt.id);
        }
      } catch (caught) {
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
        setLoading(false);
      }
    }

    void bootstrap();
  }, [
    applyView,
    handleApiError,
    initialAttemptId,
    redirectToSignIn,
    syncAttemptUrl,
    testId,
  ]);

  const questions = useMemo(() => view?.test.questions ?? [], [view]);
  const currentIndex = questions.findIndex(
    (question) => question.id === currentQuestionId,
  );
  const currentQuestion = currentIndex >= 0 ? (questions[currentIndex] ?? null) : null;
  const currentReveal = currentQuestionId
    ? getReveal(reveals, currentQuestionId)
    : null;
  const answered =
    view && currentQuestionId
      ? isQuestionAnswered(view, currentQuestionId)
      : false;
  const locked = Boolean(currentReveal) || answered;

  const progress = view
    ? getProgress(view)
    : { answered: 0, total: 0, percent: 0 };
  const navigatorItems = view ? getNavigatorItems(view) : [];
  const allAnswered = view ? canCompleteAttempt(view) : false;
  const unansweredCount = progress.total - progress.answered;

  /** Keyboard focus lands on the new question heading after navigation. */
  const focusQuestionHeading = useCallback(() => {
    requestAnimationFrame(() => questionHeadingRef.current?.focus());
  }, []);

  const focusCompletionHeading = useCallback(() => {
    requestAnimationFrame(() => completionHeadingRef.current?.focus());
  }, []);

  const submit = useCallback(async () => {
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
  }, [currentQuestion, handleApiError, locked, selectedOptionId, view]);

  const complete = useCallback(async () => {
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
  }, [focusCompletionHeading, handleApiError, view]);

  const retake = useCallback(async () => {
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
  }, [
    applyView,
    focusQuestionHeading,
    handleApiError,
    syncAttemptUrl,
    testId,
  ]);

  const goToQuestion = useCallback(
    (questionId: string) => {
      setLastRevealedId(null);
      setCurrentQuestionId(questionId);
      setSelectedOptionId(view ? getSelectedOptionId(view, questionId) : null);
      focusQuestionHeading();
    },
    [focusQuestionHeading, view],
  );

  const move = useCallback(
    (offset: number) => {
      const next = questions[currentIndex + offset];
      if (next) {
        setLastRevealedId(null);
        setCurrentQuestionId(next.id);
        setSelectedOptionId(view ? getSelectedOptionId(view, next.id) : null);
        focusQuestionHeading();
      }
    },
    [currentIndex, focusQuestionHeading, questions, view],
  );

  const dismissError = useCallback(() => setError(null), []);

  return {
    view,
    reveals,
    questions,
    currentQuestionId,
    currentIndex,
    currentQuestion,
    currentReveal,
    selectedOptionId,
    lastRevealedId,
    answered,
    locked,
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
    closeGate: () => setGateOpen(false),
    questionHeadingRef,
    completionHeadingRef,
    selectOption: setSelectedOptionId,
    dismissError,
    submit,
    complete,
    retake,
    goToQuestion,
    move,
  };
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
