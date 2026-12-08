import type { PublicQuestion } from "@/lib/content/public";
import type { AnswerReveal, AttemptView } from "./schemas";

/**
 * Pure view-model helpers for the practice runner.
 *
 * Everything here is derived from the server `AttemptView`; nothing in this
 * module decides correctness or score. Keeping the logic pure makes it easy to
 * unit test without a DOM and keeps the client components declarative.
 */

export interface AttemptProgress {
  answered: number;
  total: number;
  /** Integer 0–100, safe for a progressbar `aria-valuenow`. */
  percent: number;
}

export type ReviewReveals = Record<string, AnswerReveal>;

export function getProgress(view: AttemptView): AttemptProgress {
  const total = view.attempt.totalQuestions;
  const answeredIds = new Set(view.answers.map((answer) => answer.questionId));
  const answered = view.test.questions.filter((question) =>
    answeredIds.has(question.id),
  ).length;

  return {
    answered,
    total,
    percent: total === 0 ? 0 : Math.round((answered / total) * 100),
  };
}

export function isQuestionAnswered(view: AttemptView, questionId: string): boolean {
  return view.answers.some((answer) => answer.questionId === questionId);
}

export function getSelectedOptionId(
  view: AttemptView,
  questionId: string,
): string | null {
  return (
    view.answers.find((answer) => answer.questionId === questionId)
      ?.selectedOptionId ?? null
  );
}

export function canCompleteAttempt(view: AttemptView): boolean {
  return getProgress(view).answered === view.attempt.totalQuestions;
}

/**
 * Next unanswered question, starting after `fromQuestionId` and wrapping once.
 * Returns `null` when every question is answered.
 */
export function getNextUnansweredQuestionId(
  view: AttemptView,
  fromQuestionId?: string,
): string | null {
  const answered = new Set(view.answers.map((answer) => answer.questionId));
  const questions = view.test.questions;
  if (questions.length === 0) return null;

  const startIndex = fromQuestionId
    ? questions.findIndex((question) => question.id === fromQuestionId) + 1
    : 0;

  for (let offset = 0; offset < questions.length; offset += 1) {
    const question = questions[(startIndex + offset) % questions.length];
    if (!question) continue;
    if (!answered.has(question.id)) return question.id;
  }

  return null;
}

export interface NavigatorItem {
  questionId: string;
  questionNumber: number;
  answered: boolean;
}

export function getNavigatorItems(view: AttemptView): NavigatorItem[] {
  const answered = new Set(view.answers.map((answer) => answer.questionId));
  return view.test.questions.map((question) => ({
    questionId: question.id,
    questionNumber: question.questionNumber,
    answered: answered.has(question.id),
  }));
}

export function mergeReveal(
  reveals: ReviewReveals,
  reveal: AnswerReveal,
): ReviewReveals {
  return { ...reveals, [reveal.questionId]: reveal };
}

export function getReveal(
  reveals: ReviewReveals,
  questionId: string,
): AnswerReveal | null {
  return reveals[questionId] ?? null;
}

/** Build a `questionId → reveal` map from the post-completion review list. */
export function revealsFromReview(
  review: AnswerReveal[] | null,
): ReviewReveals {
  if (!review) return {};
  return review.reduce<ReviewReveals>((accumulator, reveal) => {
    accumulator[reveal.questionId] = reveal;
    return accumulator;
  }, {});
}

export function getOptionText(
  question: PublicQuestion,
  optionId: string | null,
): string | null {
  if (!optionId) return null;
  return question.options.find((option) => option.id === optionId)?.text ?? null;
}

export function getScoreLabel(score: number, total: number): string {
  return `${score} / ${total}`;
}

export function getScorePercent(score: number, total: number): number {
  return total === 0 ? 0 : Math.round((score / total) * 100);
}
