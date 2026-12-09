import type { PublicQuestion } from "@/lib/content/public";

/**
 * A contiguous run of questions that share one passage.
 *
 * Reading questions carry their own `passageText`. Real TCF sets often put
 * several questions under a single passage, so the runner groups *adjacent*
 * questions with identical passage text and renders the passage once. With
 * one-passage-per-question content every group has a single question, which
 * keeps today's behaviour unchanged.
 */
export interface PassageGroup {
  /** Stable key for React and lookups — the first question in the run. */
  key: string;
  passageText: string;
  questions: PublicQuestion[];
  firstQuestionNumber: number;
  lastQuestionNumber: number;
}

function normalisePassage(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  return trimmed.length > 0 ? text : null;
}

/**
 * Groups contiguous questions by identical, non-empty `passageText`.
 *
 * Questions without a passage never join a group, and identical text that is
 * separated by a different passage stays in separate groups.
 */
export function getPassageGroups(
  questions: readonly PublicQuestion[],
): PassageGroup[] {
  const groups: PassageGroup[] = [];
  let previous: PublicQuestion | null = null;

  for (const question of questions) {
    const passageText = normalisePassage(question.passageText);
    const previousText = normalisePassage(previous?.passageText ?? null);
    previous = question;

    if (!passageText) continue;

    const current = groups[groups.length - 1];

    // Only the immediately preceding question can extend a run: a question
    // without a passage (or with different text) breaks contiguity.
    if (current && previousText === passageText) {
      current.questions.push(question);
      current.lastQuestionNumber = question.questionNumber;
      continue;
    }

    groups.push({
      key: question.id,
      passageText,
      questions: [question],
      firstQuestionNumber: question.questionNumber,
      lastQuestionNumber: question.questionNumber,
    });
  }

  return groups;
}

/** The group a question belongs to, if it has a passage. */
export function getPassageGroupFor(
  groups: readonly PassageGroup[],
  questionId: string | null,
): PassageGroup | null {
  if (!questionId) return null;
  return (
    groups.find((group) =>
      group.questions.some((question) => question.id === questionId),
    ) ?? null
  );
}

/** `"Questions 3–5"` for shared passages, `null` for a single-question group. */
export function getPassageRangeLabel(group: PassageGroup): string | null {
  if (group.firstQuestionNumber === group.lastQuestionNumber) return null;
  return `Questions ${group.firstQuestionNumber}–${group.lastQuestionNumber}`;
}
