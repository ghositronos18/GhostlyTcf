import type { CefrLevel } from "@/lib/content/authoring";

/**
 * Pure scoring helpers for Listening/Reading attempts.
 *
 * The score is always computed on the server from stored option IDs; the
 * client never supplies a result. `cefr_estimate` is an advisory accuracy band
 * (PRD §10.2), not an official TCF Canada level.
 */

export interface ScorableQuestion {
  id: string;
  correctOptionId: string;
}

export interface StoredAnswer {
  selectedOptionId: string;
}

export function isCorrect(
  question: ScorableQuestion,
  selectedOptionId: string,
): boolean {
  return question.correctOptionId === selectedOptionId;
}

export interface AttemptScore {
  score: number;
  total: number;
  answered: number;
  unansweredQuestionIds: string[];
}

export function scoreAttempt(
  questions: readonly ScorableQuestion[],
  answers: Readonly<Record<string, StoredAnswer>>,
): AttemptScore {
  let score = 0;
  let answered = 0;
  const unansweredQuestionIds: string[] = [];

  for (const question of questions) {
    const answer = answers[question.id];
    if (!answer) {
      unansweredQuestionIds.push(question.id);
      continue;
    }

    answered += 1;
    if (isCorrect(question, answer.selectedOptionId)) score += 1;
  }

  return { score, total: questions.length, answered, unansweredQuestionIds };
}

/**
 * Accuracy bands used for the advisory CEFR estimate. Ordered high → low so the
 * first match wins. Values are deliberately coarse: these tests are short and
 * the label is presented to students as an indication only.
 */
export const CEFR_ACCURACY_BANDS: ReadonlyArray<{
  minimumAccuracy: number;
  level: CefrLevel;
}> = [
  { minimumAccuracy: 0.95, level: "C2" },
  { minimumAccuracy: 0.85, level: "C1" },
  { minimumAccuracy: 0.7, level: "B2" },
  { minimumAccuracy: 0.55, level: "B1" },
  { minimumAccuracy: 0.4, level: "A2" },
  { minimumAccuracy: 0, level: "A1" },
];

export function estimateCefr(score: number, total: number): CefrLevel | null {
  if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) {
    return null;
  }

  const accuracy = Math.max(0, Math.min(1, score / total));
  const band = CEFR_ACCURACY_BANDS.find(
    (candidate) => accuracy >= candidate.minimumAccuracy,
  );
  return band?.level ?? null;
}
