import { cookies } from "next/headers";
import { requireAdminClient } from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { getPublishedWritingModelAnswer } from "@/lib/content/writing";
import { WritingModelAnswerResponseSchema } from "@/lib/writing/schemas";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/writing/prompts/[promptId]/model-answer
 *
 * The only surface that returns the hidden model answer. Auth is checked before
 * any content lookup, the response is `no-store` (via `jsonOk`), and the body
 * contains exactly the prompt id, the answer text, and the constant
 * `learningExample` flag — never a database row or content metadata.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ promptId: string }> },
) {
  const { promptId } = await params;

  const auth = await getAuthenticatedUser();
  if (!auth.supabaseConfigured) {
    return jsonError(503, "service_unavailable", "Writing practice is temporarily unavailable.");
  }
  if (!auth.user) {
    let signed: string | undefined;
    try {
      signed = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
    } catch {
      return jsonError(401, "unauthenticated", "Sign in to continue.");
    }
    const token = signed ? verifySignedGuestCookie(signed) : null;
    const hash = token ? guestTokenHash(token) : null;
    if (!hash) return jsonError(401, "unauthenticated", "Sign in or create a guest trial to continue.");

    const admin = requireAdminClient();
    if ("response" in admin) return admin.response;
    const { data, error } = await admin.admin.rpc("consume_guest_writing", {
      p_token_hash: hash,
      p_prompt_id: promptId,
    });
    if (error) return jsonError(503, "storage_error", "Writing trial is temporarily unavailable.");
    const result = data as Record<string, unknown>;
    if (result.status === "expired") return jsonError(410, "guest_session_expired", "The guest trial session has expired.");
    if (result.status === "missing") return jsonError(401, "unauthenticated", "Create a guest trial to continue.");
    if (result.status === "trial_limit_reached") {
      return jsonError(403, "trial_limit_reached", "Create a Free Account to Continue & Save Your Progress.");
    }
  }

  if (!promptId || promptId.length > 120) {
    return jsonError(404, "not_found", "This prompt is not available.");
  }

  const answer = await getPublishedWritingModelAnswer(promptId);
  if (!answer) {
    return jsonError(404, "not_found", "This prompt is not available.");
  }

  const body = WritingModelAnswerResponseSchema.parse({
    promptId: answer.promptId,
    modelAnswerFr: answer.modelAnswerFr,
    learningExample: true,
  });

  return jsonOk(body);
}
