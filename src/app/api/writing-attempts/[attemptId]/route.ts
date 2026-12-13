import {
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { writingAttemptErrorResponse } from "@/lib/writing-attempts/api";
import { WritingAttemptIdSchema } from "@/lib/writing-attempts/schemas";
import { getWritingAttemptView } from "@/lib/writing-attempts/service";
import { createSupabaseWritingAttemptStore } from "@/lib/writing-attempts/supabase-store";

export const dynamic = "force-dynamic";

/**
 * GET /api/writing-attempts/[attemptId]
 *
 * Review endpoint for the signed-in owner. The payload carries the learner's
 * own text and a `modelAnswerAvailable` flag only; the model answer itself is
 * never here.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
) {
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
    const view = await getWritingAttemptView(
      createSupabaseWritingAttemptStore(admin.admin),
      { userId: auth.user.id, attemptId: parsedId.data },
    );
    return jsonOk(view);
  } catch (error) {
    return writingAttemptErrorResponse(error);
  }
}
