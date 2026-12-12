import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk, isSameOrigin } from "@/lib/api/http";
import { AttemptIdSchema } from "@/lib/attempts/schemas";
import { completeAttempt } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";
import { cookies } from "next/headers";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";
import { completeGuestPractice } from "@/lib/guest/practice";

/**
 * POST /api/attempts/[attemptId]/complete
 *
 * Scores the attempt server-side. Every question must be answered first; the
 * 409 response lists the unanswered question IDs and numbers. Completing an
 * already-completed attempt is idempotent and returns the stored result.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
  if (!isSameOrigin(request)) {
    return jsonError(
      403,
      "cross_origin_request",
      "Cross-origin requests are not allowed.",
    );
  }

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
    try {
      const view = await completeGuestPractice(admin.admin, hash, test);
      return jsonOk(view);
    } catch (error) {
      if (error instanceof Error && error.message === "unanswered_questions") {
        return jsonError(409, "unanswered_questions", "Answer every question before finishing.");
      }
      return jsonError(503, "storage_error", "Guest practice is temporarily unavailable.");
    }
  }

  try {
    const view = await completeAttempt(
      createSupabaseAttemptStore(admin.admin),
      {
        userId: auth.user.id,
        attemptId: parsedId.data,
      },
    );
    return jsonOk(view);
  } catch (error) {
    return attemptErrorResponse(error);
  }
}
