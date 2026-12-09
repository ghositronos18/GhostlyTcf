import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOKMARK_ITEM_TYPE } from "./schemas";

/**
 * Reads the signed-in user's saved Writing prompt ids with the user-context
 * client. The owner-only RLS policy (`auth.uid() = user_id`) means the filter
 * below is a belt-and-braces guard, not the security boundary.
 *
 * Returns `[]` on any error: bookmarks are a convenience, and a bookmark read
 * failure must never take down the library page.
 */
export async function getBookmarkedWritingPromptIds(
  supabase: SupabaseClient | null,
  userId: string | null,
): Promise<string[]> {
  if (!supabase || !userId) return [];

  const { data, error } = await supabase
    .from("bookmarks")
    .select("item_id")
    .eq("user_id", userId)
    .eq("item_type", BOOKMARK_ITEM_TYPE);

  if (error) return [];

  return (data ?? [])
    .map((row) => row.item_id)
    .filter((itemId): itemId is string => typeof itemId === "string");
}

/**
 * Single-prompt bookmark lookup for the detail route. Same owner-RLS boundary as
 * the list read; any failure reads as "not saved" so the page still renders.
 */
export async function isWritingPromptBookmarked(
  supabase: SupabaseClient | null,
  userId: string | null,
  promptId: string,
): Promise<boolean> {
  if (!supabase || !userId) return false;

  const { data, error } = await supabase
    .from("bookmarks")
    .select("item_id")
    .eq("user_id", userId)
    .eq("item_type", BOOKMARK_ITEM_TYPE)
    .eq("item_id", promptId)
    .maybeSingle();

  if (error) return false;
  return Boolean(data);
}
