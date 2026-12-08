import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk, isSameOrigin } from "@/lib/api/http";
import { AttemptIdSchema } from "@/lib/attempts/schemas";
import { completeAttempt } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";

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
  if ("response" in auth) return auth.response;

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const { attemptId } = await params;
  const parsedId = AttemptIdSchema.safeParse(attemptId);
  if (!parsedId.success) {
    return jsonError(404, "attempt_not_found", "Attempt not found.");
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
