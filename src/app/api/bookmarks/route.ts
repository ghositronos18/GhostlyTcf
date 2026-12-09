import { requireApiUser } from "@/lib/api/guards";
import {
  isSameOrigin,
  jsonError,
  jsonOk,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import { getPublishedWritingPromptById } from "@/lib/content/writing";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  BookmarkRequestSchema,
  BookmarkResponseSchema,
  type BookmarkRequest,
} from "@/lib/writing/schemas";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

type ParsedRequest =
  | { ok: true; value: BookmarkRequest }
  | { ok: false; response: ReturnType<typeof jsonError> };

/**
 * Shared request handling: same-origin guard, body limit, schema validation.
 * `itemType` is a literal today, but keeping it in the body means the same
 * endpoint can accept other bookmarkable item types later without a breaking
 * change.
 */
async function parseBookmarkRequest(
  request: Request,
): Promise<ParsedRequest> {
  if (!isSameOrigin(request)) {
    return {
      ok: false,
      response: jsonError(
        403,
        "cross_origin_request",
        "Cross-origin requests are not allowed.",
      ),
    };
  }

  const body = await readJsonBody(request);
  if (!body.ok) return { ok: false, response: body.response };

  const parsed = parseWithSchema(BookmarkRequestSchema, body.value);
  if (!parsed.ok) return { ok: false, response: parsed.response };

  return { ok: true, value: parsed.value };
}

/**
 * Resolves the authenticated user and a user-context client. Bookmarks are
 * written with the user's own JWT, so the owner-only RLS policies — not a
 * service role — decide what is allowed.
 */
async function requireUserClient(): Promise<
  | { user: User; supabase: SupabaseClient }
  | { response: ReturnType<typeof jsonError> }
> {
  const auth = await requireApiUser();
  if ("response" in auth) return auth;

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      response: jsonError(
        503,
        "service_unavailable",
        "The bookmark service is not configured.",
      ),
    };
  }

  return { user: auth.user, supabase };
}

async function isPublishedPrompt(itemId: string): Promise<boolean> {
  const detail = await getPublishedWritingPromptById(itemId);
  return detail.prompt !== null;
}

function writeFailed(error: unknown, action: string) {
  console.error(`[api/bookmarks] ${action} failed`, error);
  return jsonError(
    500,
    "internal_error",
    "Something went wrong. Please try again.",
  );
}

/**
 * POST /api/bookmarks
 *
 * Idempotent add. `upsert` on `(user_id, item_type, item_id)` keeps a double
 * click or a retried request from erroring on the unique constraint.
 */
export async function POST(request: Request) {
  const parsed = await parseBookmarkRequest(request);
  if (!parsed.ok) return parsed.response;

  const context = await requireUserClient();
  if ("response" in context) return context.response;

  const { itemType, itemId } = parsed.value;

  if (itemType === "writing_prompt" && !(await isPublishedPrompt(itemId))) {
    return jsonError(404, "not_found", "This prompt is not available.");
  }

  const { error } = await context.supabase.from("bookmarks").upsert(
    {
      user_id: context.user.id,
      item_type: itemType,
      item_id: itemId,
    },
    { onConflict: "user_id,item_type,item_id", ignoreDuplicates: true },
  );

  if (error) return writeFailed(error, "insert");

  return jsonOk(
    BookmarkResponseSchema.parse({ itemId, bookmarked: true }),
  );
}

/**
 * DELETE /api/bookmarks
 *
 * Idempotent remove: deleting a bookmark that is already gone is a success.
 */
export async function DELETE(request: Request) {
  const parsed = await parseBookmarkRequest(request);
  if (!parsed.ok) return parsed.response;

  const context = await requireUserClient();
  if ("response" in context) return context.response;

  const { itemType, itemId } = parsed.value;

  const { error } = await context.supabase
    .from("bookmarks")
    .delete()
    .eq("user_id", context.user.id)
    .eq("item_type", itemType)
    .eq("item_id", itemId);

  if (error) return writeFailed(error, "delete");

  return jsonOk(
    BookmarkResponseSchema.parse({ itemId, bookmarked: false }),
  );
}
