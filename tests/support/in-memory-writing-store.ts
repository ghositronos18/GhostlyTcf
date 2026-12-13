import { randomUUID } from "node:crypto";
import type {
  NewWritingAttemptRecord,
  SubmitWritingAttemptInput,
  UpdateWritingDraftInput,
  WritingAttemptRecord,
  WritingAttemptStore,
} from "@/lib/writing-attempts/store";

/**
 * Test double for `WritingAttemptStore`.
 *
 * Mirrors the Supabase adapter's guarantees without credentials: only
 * `draft` rows can be updated or submitted, a missing/other-owner row returns
 * `null`, and the prompt resolves only while it is published. The service
 * layer owns all lifecycle rules, so these tests exercise the same code paths
 * that run in production.
 */

export const DEFAULT_WRITING_VERSION = "2026.12.07-starter";

export interface InMemoryWritingStore extends WritingAttemptStore {
  readonly attempts: Map<string, WritingAttemptRecord>;
  readonly createCount: number;
  setPublished(published: boolean): void;
}

export interface InMemoryWritingStoreOptions {
  published?: boolean;
  version?: string;
}

function cloneAttempt(attempt: WritingAttemptRecord): WritingAttemptRecord {
  return { ...attempt };
}

export function createInMemoryWritingStore(
  options: InMemoryWritingStoreOptions = {},
): InMemoryWritingStore {
  const attempts = new Map<string, WritingAttemptRecord>();
  const version = options.version ?? DEFAULT_WRITING_VERSION;
  let published = options.published ?? true;
  let createCount = 0;

  const store: InMemoryWritingStore = {
    attempts,
    get createCount() {
      return createCount;
    },

    setPublished(next: boolean) {
      published = next;
    },

    async findPublishedPrompt(promptId, contentVersion) {
      if (!published) return null;
      if (contentVersion && contentVersion !== version) return null;
      return { promptId, contentVersion: version };
    },

    async findLatestAttempt(userId, promptId, contentVersion) {
      const matches = [...attempts.values()]
        .filter(
          (attempt) =>
            attempt.userId === userId &&
            attempt.promptId === promptId &&
            attempt.contentVersion === contentVersion,
        )
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

      return matches[0] ? cloneAttempt(matches[0]) : null;
    },

    async createAttempt(input: NewWritingAttemptRecord) {
      createCount += 1;
      const now = new Date().toISOString();
      const attempt: WritingAttemptRecord = {
        id: randomUUID(),
        userId: input.userId,
        promptId: input.promptId,
        contentVersion: input.contentVersion,
        answerText: "",
        status: "draft",
        submittedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      attempts.set(attempt.id, attempt);
      return cloneAttempt(attempt);
    },

    async findAttempt(attemptId, userId) {
      const attempt = attempts.get(attemptId);
      if (!attempt || attempt.userId !== userId) return null;
      return cloneAttempt(attempt);
    },

    async updateDraft(input: UpdateWritingDraftInput) {
      const attempt = attempts.get(input.attemptId);
      if (!attempt || attempt.userId !== input.userId) return null;
      if (attempt.status !== "draft") return null;

      attempt.answerText = input.answerText;
      attempt.updatedAt = new Date().toISOString();
      return cloneAttempt(attempt);
    },

    async submitAttempt(input: SubmitWritingAttemptInput) {
      const attempt = attempts.get(input.attemptId);
      if (!attempt || attempt.userId !== input.userId) return null;
      if (attempt.status !== "draft") return null;

      attempt.status = "submitted";
      attempt.submittedAt = input.submittedAt;
      attempt.updatedAt = new Date().toISOString();
      return cloneAttempt(attempt);
    },

    async hasSubmittedAttempt(userId, promptId, contentVersion) {
      return [...attempts.values()].some(
        (attempt) =>
          attempt.userId === userId &&
          attempt.promptId === promptId &&
          attempt.contentVersion === contentVersion &&
          attempt.status === "submitted",
      );
    },
  };

  return store;
}
