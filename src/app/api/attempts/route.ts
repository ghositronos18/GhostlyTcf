import {
  jsonError,
  jsonOk,
  isSameOrigin,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { StartAttemptRequestSchema } from "@/lib/attempts/schemas";
import { startAttempt } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";

/**
 * POST /api/attempts
 *
 * Starts (or resumes) a Listening/Reading attempt for the signed-in user.
 * The response contains the public test and no hidden answer material.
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

  const parsed = parseWithSchema(StartAttemptRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  try {
    const view = await startAttempt(createSupabaseAttemptStore(admin.admin), {
      userId: auth.user.id,
      testId: parsed.value.testId,
    });
    return jsonOk(view, view.resumed ? 200 : 201);
  } catch (error) {
    return attemptErrorResponse(error);
  }
}
