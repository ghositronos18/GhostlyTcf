import { z } from "zod";

/**
 * Request/response contracts for the Writing library endpoints.
 *
 * These are the leak guardrail for the reveal endpoint too: the response is
 * exactly the prompt id, the answer text, and the constant learning-example
 * flag. No prompt row, no DB metadata.
 */

export const BOOKMARK_ITEM_TYPE = "writing_prompt" as const;
export const BookmarkItemTypeSchema = z.literal(BOOKMARK_ITEM_TYPE);
export type BookmarkItemType = z.infer<typeof BookmarkItemTypeSchema>;

export const BookmarkRequestSchema = z
  .object({
    itemType: BookmarkItemTypeSchema,
    itemId: z.string().trim().min(1).max(120),
  })
  .strict();
export type BookmarkRequest = z.infer<typeof BookmarkRequestSchema>;

export const BookmarkResponseSchema = z.object({
  itemId: z.string().min(1),
  bookmarked: z.boolean(),
});
export type BookmarkResponse = z.infer<typeof BookmarkResponseSchema>;

export const WritingModelAnswerResponseSchema = z.object({
  promptId: z.string().min(1),
  modelAnswerFr: z.string().min(1),
  learningExample: z.literal(true),
});
export type WritingModelAnswerResponse = z.infer<
  typeof WritingModelAnswerResponseSchema
>;
