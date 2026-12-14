import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CefrLevel, ExamModule } from "@/lib/content/authoring";
import { getPublishedVersionKeys } from "@/lib/content/published";
import { AttemptError } from "./service";
import type {
  AttemptQuestionRecord,
  AttemptRecord,
  AttemptStore,
  AttemptTestRecord,
  CompletionPatch,
  NewAttemptRecord,
  RecordAnswerResult,
  StoredAnswers,
} from "./store";

/**
 * Supabase implementation of `AttemptStore`.
 *
 * All reads/writes use the service-role client because content tables have no
 * anon/authenticated SELECT policy and attempt writes are server-only. Every
 * attempt query is filtered by `user_id` in addition to the database-side
 * ownership check inside the answer RPC.
 */

const ATTEMPT_COLUMNS =
  "id, user_id, module, test_id, content_version, status, score, total_questions, cefr_estimate, answers, completed_at, created_at, updated_at";

const QUESTION_COLUMNS =
  "id, question_number, cefr_level, prompt_text, options_json, passage_text, audio_object_key, correct_option_id, transcript_fr, translation_en, key_sentence, explanation_en, distractor_explanations, vocabulary_json, is_unique";

function storageError(): AttemptError {
  return new AttemptError(
    503,
    "storage_error",
    "The attempt service is temporarily unavailable.",
  );
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asStringRecord(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

function normalizeAnswers(value: unknown): StoredAnswers {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const answers: StoredAnswers = {};
  for (const [questionId, entry] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;

    const selectedOptionId = asString(
      (entry as Record<string, unknown>).selectedOptionId,
    );
    if (!selectedOptionId) continue;

    answers[questionId] = {
      selectedOptionId,
      answeredAt:
        asString((entry as Record<string, unknown>).answeredAt) ?? "",
    };
  }
  return answers;
}

function mapAttemptRow(row: Record<string, unknown>): AttemptRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    module: row.module as ExamModule,
    testId: String(row.test_id),
    contentVersion: String(row.content_version),
    status: row.status === "completed" ? "completed" : "in_progress",
    score: typeof row.score === "number" ? row.score : 0,
    totalQuestions:
      typeof row.total_questions === "number" ? row.total_questions : 0,
    cefrEstimate: (row.cefr_estimate as CefrLevel | null) ?? null,
    answers: normalizeAnswers(row.answers),
    completedAt: (row.completed_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapQuestionRow(row: Record<string, unknown>): AttemptQuestionRecord {
  const rawOptions = Array.isArray(row.options_json) ? row.options_json : [];

  return {
    id: String(row.id),
    questionNumber:
      typeof row.question_number === "number" ? row.question_number : 0,
    cefrLevel: row.cefr_level as CefrLevel,
    promptText: String(row.prompt_text),
    options: rawOptions.flatMap((option) => {
      if (!option || typeof option !== "object") return [];
      const candidate = option as Record<string, unknown>;
      const id = asString(candidate.id);
      const text = asString(candidate.text);
      return id && text ? [{ id, text }] : [];
    }),
    passageText: (row.passage_text as string | null) ?? null,
    audioObjectKey: (row.audio_object_key as string | null) ?? null,
    correctOptionId: String(row.correct_option_id),
    transcriptFr: (row.transcript_fr as string | null) ?? null,
    translationEn: (row.translation_en as string | null) ?? null,
    keySentence: (row.key_sentence as string | null) ?? null,
    explanationEn: String(row.explanation_en),
    distractorExplanations: asStringRecord(row.distractor_explanations),
    vocabulary: Array.isArray(row.vocabulary_json)
      ? row.vocabulary_json.flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const candidate = entry as Record<string, unknown>;
          const term = asString(candidate.term);
          const meaning = asString(candidate.meaning);
          return term && meaning ? [{ term, meaning }] : [];
        })
      : null,
    isUnique: row.is_unique === true,
  };
}

export function createSupabaseAttemptStore(
  admin: SupabaseClient,
): AttemptStore {
  return {
    async findPublishedTest(testId, contentVersion) {
      const versions = await getPublishedVersionKeys(admin);
      if (!versions || versions.length === 0) return null;
      if (contentVersion && !versions.includes(contentVersion)) return null;

      const { data: testRow, error: testError } = await admin
        .from("tests")
        .select("id, content_version, module, title, test_number, is_guest_eligible")
        .eq("id", testId)
        .in("content_version", contentVersion ? [contentVersion] : versions)
        .limit(1)
        .maybeSingle();

      if (testError) throw storageError();
      if (!testRow) return null;

      const { data: questionRows, error: questionError } = await admin
        .from("questions")
        .select(QUESTION_COLUMNS)
        .eq("test_id", testId)
        .eq("content_version", testRow.content_version)
        .eq("status", "published")
        .order("question_number", { ascending: true });

      if (questionError) throw storageError();

      const questions = ((questionRows ?? []) as Record<string, unknown>[]).map(
        mapQuestionRow,
      );

      return {
        id: String(testRow.id),
        contentVersion: String(testRow.content_version),
        module: testRow.module as ExamModule,
        title: String(testRow.title),
        testNumber:
          typeof testRow.test_number === "number" ? testRow.test_number : 0,
        isGuestEligible: Boolean(testRow.is_guest_eligible),
        questions,
      } satisfies AttemptTestRecord;
    },

    async findOpenAttempt(userId, testId, contentVersion) {
      const { data, error } = await admin
        .from("test_attempts")
        .select(ATTEMPT_COLUMNS)
        .eq("user_id", userId)
        .eq("test_id", testId)
        .eq("content_version", contentVersion)
        .eq("status", "in_progress")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw storageError();
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async createAttempt(input: NewAttemptRecord) {
      const { data, error } = await admin
        .from("test_attempts")
        .insert({
          user_id: input.userId,
          module: input.module,
          test_id: input.testId,
          content_version: input.contentVersion,
          status: "in_progress",
          score: 0,
          total_questions: input.totalQuestions,
          answers: {},
          completed_at: null,
        })
        .select(ATTEMPT_COLUMNS)
        .single();

      if (error || !data) throw storageError();
      return mapAttemptRow(data as Record<string, unknown>);
    },

    async findAttempt(attemptId, userId) {
      const { data, error } = await admin
        .from("test_attempts")
        .select(ATTEMPT_COLUMNS)
        .eq("id", attemptId)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        // An invalid UUID cannot match a row; treat it as "not found".
        if (error.code === "22P02") return null;
        throw storageError();
      }
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async recordAnswer(input): Promise<RecordAnswerResult> {
      const { data, error } = await admin.rpc("record_attempt_answer", {
        p_attempt_id: input.attemptId,
        p_user_id: input.userId,
        p_question_id: input.questionId,
        p_selected_option_id: input.selectedOptionId,
      });

      if (error) throw storageError();

      const status =
        data && typeof data === "object"
          ? (data as Record<string, unknown>).status
          : null;

      switch (status) {
        case "recorded":
          return { status: "recorded" };
        case "already_answered":
          return { status: "already_answered" };
        case "not_found":
          return { status: "not_found" };
        case "not_in_progress":
          return { status: "not_in_progress" };
        case "invalid_question":
          return { status: "invalid_question" };
        default:
          throw storageError();
      }
    },

    async completeAttempt(input: {
      attemptId: string;
      userId: string;
      patch: CompletionPatch;
    }) {
      const { data, error } = await admin
        .from("test_attempts")
        .update({
          status: "completed",
          score: input.patch.score,
          total_questions: input.patch.totalQuestions,
          cefr_estimate: input.patch.cefrEstimate,
          completed_at: input.patch.completedAt,
        })
        .eq("id", input.attemptId)
        .eq("user_id", input.userId)
        .eq("status", "in_progress")
        .select(ATTEMPT_COLUMNS)
        .maybeSingle();

      if (error) throw storageError();
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async listAttempts(userId, options) {
      const limit = Math.min(Math.max(1, Math.trunc(options.limit)), 100);
      const offset = Math.max(0, Math.trunc(options.offset));

      const { data, error, count } = await admin
        .from("test_attempts")
        .select(ATTEMPT_COLUMNS, { count: "exact" })
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1);

      if (error) throw storageError();

      return {
        attempts: ((data ?? []) as Record<string, unknown>[]).map(mapAttemptRow),
        total: count ?? 0,
      };
    },

    async hasActiveEntitlement(userId, productId) {
      if (productId !== "unique_bank_unlock") return false;
      const { data, error } = await admin
        .from("profiles")
        .select("has_unique_bank")
        .eq("id", userId)
        .maybeSingle();

      if (error) throw storageError();
      return Boolean(data?.has_unique_bank);
    },
  };
}
