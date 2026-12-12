import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { AttemptIdSchema } from "@/lib/attempts/schemas";
import { getAttemptView } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";
import { cookies } from "next/headers";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";
import { getGuestPractice } from "@/lib/guest/practice";

/**
 * GET /api/attempts/[attemptId]
 *
 * Resume/review endpoint. While the attempt is in progress the payload only
 * contains the user's own selections; the answer key appears in `review` only
 * after the attempt has been completed.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
  const auth = await requireApiUser();

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const { attemptId } = await params;
  const parsedId = AttemptIdSchema.safeParse(attemptId);
  if (!parsedId.success) {
    return jsonError(404, "attempt_not_found", "Attempt not found.");
  }

  if ("response" in auth) {
    const signed = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
    const token = signed ? verifySignedGuestCookie(signed) : null;
    const hash = token ? guestTokenHash(token) : null;
    if (!hash) return jsonError(401, "unauthenticated", "Sign in or create a guest trial to continue.");
    const { data, error } = await admin.admin.rpc("guest_session_status", { p_token_hash: hash });
    if (error) return jsonError(503, "storage_error", "Guest practice is temporarily unavailable.");
    const status = data as Record<string, unknown>;
    const attempt = status.guest_attempt as Record<string, unknown> | null;
    if (!attempt?.testId) return jsonError(404, "attempt_not_found", "Attempt not found.");
    const contentVersion =
      typeof attempt.contentVersion === "string" && attempt.contentVersion.length > 0
        ? attempt.contentVersion
        : undefined;
    const test = await createSupabaseAttemptStore(admin.admin).findPublishedTest(String(attempt.testId), contentVersion);
    if (!test) return jsonError(404, "test_not_found", "This test is not available.");
    const view = await getGuestPractice(admin.admin, hash, test);
    return view ? jsonOk(view) : jsonError(404, "attempt_not_found", "Attempt not found.");
  }

  try {
    const view = await getAttemptView(createSupabaseAttemptStore(admin.admin), {
      userId: auth.user.id,
      attemptId: parsedId.data,
    });
    return jsonOk(view);
  } catch (error) {
    return attemptErrorResponse(error);
  }
}
