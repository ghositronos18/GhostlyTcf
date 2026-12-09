import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttemptView, SubmitAnswerResponse } from "@/lib/attempts/schemas";
import type { AttemptQuestionRecord, AttemptTestRecord } from "@/lib/attempts/store";

export interface GuestPracticeSession {
  id: string;
  module: "listening" | "reading";
  testId: string;
  contentVersion: string;
  status: "in_progress" | "completed";
  answers: Record<string, { selectedOptionId: string; answeredAt: string }>;
}

function publicQuestion(question: AttemptQuestionRecord) {
  return {
    id: question.id,
    questionNumber: question.questionNumber,
    cefrLevel: question.cefrLevel,
    promptText: question.promptText,
    options: question.options.map((option) => ({ id: option.id, text: option.text })),
    passageText: question.passageText,
    audioObjectKey: question.audioObjectKey,
  };
}

function reveal(question: AttemptQuestionRecord, selectedOptionId: string) {
  return {
    questionId: question.id,
    questionNumber: question.questionNumber,
    selectedOptionId,
    correctOptionId: question.correctOptionId,
    isCorrect: question.correctOptionId === selectedOptionId,
    explanationEn: question.explanationEn,
    transcriptFr: question.transcriptFr,
    translationEn: question.translationEn,
    keySentence: question.keySentence,
    distractorExplanations: question.distractorExplanations,
    vocabulary: question.vocabulary,
  };
}

function guestView(test: AttemptTestRecord, session: GuestPracticeSession, resumed: boolean): AttemptView {
  const answers = test.questions.flatMap((question) => {
    const stored = session.answers[question.id];
    return stored ? [{ questionId: question.id, selectedOptionId: stored.selectedOptionId, answeredAt: stored.answeredAt }] : [];
  });
  const review = session.status === "completed"
    ? test.questions.flatMap((question) => {
        const stored = session.answers[question.id];
        return stored ? [reveal(question, stored.selectedOptionId)] : [];
      })
    : null;
  const score = test.questions.reduce((total, question) => {
    const stored = session.answers[question.id];
    return total + (stored?.selectedOptionId === question.correctOptionId ? 1 : 0);
  }, 0);
  return {
    attempt: {
      id: session.id,
      module: test.module,
      testId: test.id,
      contentVersion: test.contentVersion,
      status: session.status,
      score,
      totalQuestions: test.questions.length,
      cefrEstimate: null,
      createdAt: new Date().toISOString(),
      completedAt: session.status === "completed" ? new Date().toISOString() : null,
    },
    test: {
      id: test.id,
      module: test.module,
      title: test.title,
      testNumber: test.testNumber,
      isGuestEligible: test.isGuestEligible,
      questionCount: test.questions.length,
      questions: test.questions.map(publicQuestion),
    },
    answers,
    review,
    resumed,
    cefrEstimateIsAdvisory: true,
  };
}

async function getSession(admin: SupabaseClient, hash: string) {
  const { data, error } = await admin.rpc("guest_session_status", { p_token_hash: hash });
  if (error) return null;
  const result = data as Record<string, unknown>;
  if (result.status !== "active") return null;
  const attempt = result.guest_attempt as Record<string, unknown> | null;
  if (!attempt?.testId) return null;
  return attempt as unknown as GuestPracticeSession;
}

export async function startGuestPractice(admin: SupabaseClient, hash: string, test: AttemptTestRecord) {
  const existingStatus = await admin.rpc("guest_session_status", { p_token_hash: hash });
  if (existingStatus.error) throw new Error("storage_error");
  const existingResult = existingStatus.data as Record<string, unknown>;
  const existingAttempt = existingResult.guest_attempt as Record<string, unknown> | null;

  if (existingResult.status === "active" && existingAttempt?.testId === test.id) {
    if (existingAttempt.status === "completed") throw new Error("trial_limit_reached");
    if (existingAttempt.status === "in_progress") {
      const session: GuestPracticeSession = {
        id: String(existingResult.session_id ?? existingAttempt.id ?? hash.slice(0, 36)),
        module: test.module as "listening" | "reading",
        testId: test.id,
        contentVersion: test.contentVersion,
        status: "in_progress",
        answers: (existingAttempt.answers as GuestPracticeSession["answers"] | undefined) ?? {},
      };
      return guestView(test, session, true);
    }
  }

  const key = `guest:${hash}:${test.id}`;
  const { data, error } = await admin.rpc("consume_guest_listening_reading", {
    p_token_hash: hash,
    p_module: test.module,
    p_test_id: test.id,
    p_content_version: test.contentVersion,
    p_guest_attempt_key: key,
  });
  if (error) throw new Error("storage_error");
  const result = data as Record<string, unknown>;
  if (result.status === "trial_limit_reached") throw new Error("trial_limit_reached");
  if (result.status === "expired") throw new Error("guest_session_expired");
  if (result.status === "missing") throw new Error("missing_guest_session");

  const status = await admin.rpc("guest_session_status", { p_token_hash: hash });
  if (status.error) throw new Error("storage_error");
  const statusResult = status.data as Record<string, unknown>;
  const attempt = statusResult.guest_attempt as Record<string, unknown> | null;
  if (!attempt?.testId) throw new Error("missing_guest_session");
  const session: GuestPracticeSession = {
    id: String(statusResult.session_id ?? attempt.id ?? hash.slice(0, 36)),
    module: test.module as "listening" | "reading",
    testId: test.id,
    contentVersion: test.contentVersion,
    status: attempt.status === "completed" ? "completed" : "in_progress",
    answers: (attempt.answers as GuestPracticeSession["answers"] | undefined) ?? {},
  };
  return guestView(test, session, result.status === "resumed");
}

export async function getGuestPractice(admin: SupabaseClient, hash: string, test: AttemptTestRecord) {
  const session = await getSession(admin, hash);
  if (!session || session.testId !== test.id) return null;
  return guestView(test, session, true);
}

export async function submitGuestAnswer(
  admin: SupabaseClient,
  hash: string,
  test: AttemptTestRecord,
  questionId: string,
  selectedOptionId: string,
): Promise<SubmitAnswerResponse> {
  const session = await getSession(admin, hash);
  if (!session) throw new Error("missing_guest_session");
  if (session.status !== "in_progress") throw new Error("attempt_completed");
  const question = test.questions.find((entry) => entry.id === questionId);
  if (!question) throw new Error("question_not_in_test");
  if (!question.options.some((option) => option.id === selectedOptionId)) throw new Error("invalid_option");

  const existing = session.answers[questionId];
  if (!existing) {
    session.answers[questionId] = { selectedOptionId, answeredAt: new Date().toISOString() };
    const { error } = await admin
      .from("guest_sessions")
      .update({ guest_attempt: session })
      .eq("token_hash", hash);
    if (error) throw new Error("storage_error");
  }
  const stored = session.answers[questionId]!;
  const view = guestView(test, session, false);
  return {
    attempt: view.attempt,
    answer: reveal(question, stored.selectedOptionId),
    alreadyAnswered: Boolean(existing),
  };
}

export async function completeGuestPractice(admin: SupabaseClient, hash: string, test: AttemptTestRecord) {
  const session = await getSession(admin, hash);
  if (!session) throw new Error("missing_guest_session");
  if (session.status === "completed") return guestView(test, session, false);
  const unanswered = test.questions.filter((question) => !session.answers[question.id]);
  if (unanswered.length > 0) throw new Error("unanswered_questions");
  session.status = "completed";
  const { error } = await admin
    .from("guest_sessions")
    .update({ guest_attempt: session, is_completed: true })
    .eq("token_hash", hash);
  if (error) throw new Error("storage_error");
  return guestView(test, session, false);
}
