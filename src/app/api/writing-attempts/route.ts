import {
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import {
  isSameOrigin,
  jsonError,
  jsonOk,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import { writingAttemptErrorResponse } from "@/lib/writing-attempts/api";
import { StartWritingAttemptRequestSchema } from "@/lib/writing-attempts/schemas";
import { startOrResumeWritingAttempt } from "@/lib/writing-attempts/service";
import { createSupabaseWritingAttemptStore } from "@/lib/writing-attempts/supabase-store";

export const dynamic = "force-dynamic";

/**
 * POST /api/writing-attempts
 *
 * Starts (201) or resumes (200) the signed-in user's Writing attempt for one
 * published prompt. The response carries the learner's own draft plus a
 * `modelAnswerAvailable` flag — never the model answer itself.
 */
export async function POST(request: Request) {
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

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = parseWithSchema(StartWritingAttemptRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await startOrResumeWritingAttempt(
      createSupabaseWritingAttemptStore(admin.admin),
      { userId: auth.user.id, promptId: parsed.value.promptId },
    );
    return jsonOk(result.view, result.created ? 201 : 200);
  } catch (error) {
    return writingAttemptErrorResponse(error);
  }
}
