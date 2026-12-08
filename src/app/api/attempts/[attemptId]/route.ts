import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { AttemptIdSchema } from "@/lib/attempts/schemas";
import { getAttemptView } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";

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
  if ("response" in auth) return auth.response;

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const { attemptId } = await params;
  const parsedId = AttemptIdSchema.safeParse(attemptId);
  if (!parsedId.success) {
    return jsonError(404, "attempt_not_found", "Attempt not found.");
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
