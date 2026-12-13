import {
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk, isSameOrigin } from "@/lib/api/http";
import { writingAttemptErrorResponse } from "@/lib/writing-attempts/api";
import { WritingAttemptIdSchema } from "@/lib/writing-attempts/schemas";
import { submitWritingAttempt } from "@/lib/writing-attempts/service";
import { createSupabaseWritingAttemptStore } from "@/lib/writing-attempts/supabase-store";

export const dynamic = "force-dynamic";

/**
 * POST /api/writing-attempts/[attemptId]/submit
 *
 * Locks the attempt. A non-empty answer is required and the first submit wins;
 * a repeat submit is idempotent and returns the already-locked attempt.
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
  const parsedId = WritingAttemptIdSchema.safeParse(attemptId);
  if (!parsedId.success) {
    return jsonError(404, "attempt_not_found", "Writing attempt not found.");
  }

  try {
    const view = await submitWritingAttempt(
      createSupabaseWritingAttemptStore(admin.admin),
      { userId: auth.user.id, attemptId: parsedId.data },
    );
    return jsonOk(view);
  } catch (error) {
    return writingAttemptErrorResponse(error);
  }
}
