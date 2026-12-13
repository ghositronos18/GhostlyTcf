import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublishedVersionKeys } from "@/lib/content/published";
import { WritingAttemptError } from "./service";
import type {
  NewWritingAttemptRecord,
  PublishedWritingPromptRecord,
  SubmitWritingAttemptInput,
  UpdateWritingDraftInput,
  WritingAttemptRecord,
  WritingAttemptStore,
} from "./store";

/**
 * Supabase implementation of `WritingAttemptStore`.
 *
 * `writing_attempts` has RLS enabled with owner-only policies, but the API
 * routes use the service-role client (writing content is server-only too), so
 * every query is also filtered by `user_id` here. That keeps the service
 * layer's ownership rules true even if a policy is ever loosened.
 */

const ATTEMPT_COLUMNS =
  "id, user_id, prompt_id, content_version, answer_text, status, submitted_at, created_at, updated_at";

function storageError(): WritingAttemptError {
  return new WritingAttemptError(
    503,
    "storage_error",
    "Writing practice is temporarily unavailable.",
  );
}

function mapAttemptRow(row: Record<string, unknown>): WritingAttemptRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    promptId: String(row.prompt_id),
    contentVersion: String(row.content_version),
    answerText: typeof row.answer_text === "string" ? row.answer_text : "",
    status: row.status === "submitted" ? "submitted" : "draft",
    submittedAt: (row.submitted_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function createSupabaseWritingAttemptStore(
  admin: SupabaseClient,
): WritingAttemptStore {
  return {
    async findPublishedPrompt(
      promptId,
      contentVersion,
    ): Promise<PublishedWritingPromptRecord | null> {
      const versions = await getPublishedVersionKeys(admin);
      if (!versions || versions.length === 0) return null;
      if (contentVersion && !versions.includes(contentVersion)) return null;

      const { data, error } = await admin
        .from("writing_prompts")
        .select("id, content_version")
        .eq("id", promptId)
        .in("content_version", contentVersion ? [contentVersion] : versions)
        .limit(1)
        .maybeSingle();

      if (error) throw storageError();
      if (!data) return null;

      return {
        promptId: String(data.id),
        contentVersion: String(data.content_version),
      } satisfies PublishedWritingPromptRecord;
    },

    async findLatestAttempt(userId, promptId, contentVersion) {
      const { data, error } = await admin
        .from("writing_attempts")
        .select(ATTEMPT_COLUMNS)
        .eq("user_id", userId)
        .eq("prompt_id", promptId)
        .eq("content_version", contentVersion)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw storageError();
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async createAttempt(input: NewWritingAttemptRecord) {
      const { data, error } = await admin
        .from("writing_attempts")
        .insert({
          user_id: input.userId,
          prompt_id: input.promptId,
          content_version: input.contentVersion,
          answer_text: "",
          status: "draft",
          submitted_at: null,
        })
        .select(ATTEMPT_COLUMNS)
        .single();

      if (error || !data) throw storageError();
      return mapAttemptRow(data as Record<string, unknown>);
    },

    async findAttempt(attemptId, userId) {
      const { data, error } = await admin
        .from("writing_attempts")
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

    async updateDraft(input: UpdateWritingDraftInput) {
      const { data, error } = await admin
        .from("writing_attempts")
        .update({ answer_text: input.answerText })
        .eq("id", input.attemptId)
        .eq("user_id", input.userId)
        .eq("status", "draft")
        .select(ATTEMPT_COLUMNS)
        .maybeSingle();

      if (error) throw storageError();
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async submitAttempt(input: SubmitWritingAttemptInput) {
      const { data, error } = await admin
        .from("writing_attempts")
        .update({ status: "submitted", submitted_at: input.submittedAt })
        .eq("id", input.attemptId)
        .eq("user_id", input.userId)
        .eq("status", "draft")
        .select(ATTEMPT_COLUMNS)
        .maybeSingle();

      if (error) throw storageError();
      return data ? mapAttemptRow(data as Record<string, unknown>) : null;
    },

    async hasSubmittedAttempt(userId, promptId, contentVersion) {
      const { count, error } = await admin
        .from("writing_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("prompt_id", promptId)
        .eq("content_version", contentVersion)
        .eq("status", "submitted");

      if (error) throw storageError();
      return (count ?? 0) > 0;
    },
  };
}
