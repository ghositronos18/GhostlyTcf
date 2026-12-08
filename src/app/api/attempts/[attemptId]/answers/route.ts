import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import {
  jsonError,
  jsonOk,
  isSameOrigin,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import {
  AttemptIdSchema,
  SubmitAnswerRequestSchema,
} from "@/lib/attempts/schemas";
import { submitAnswer } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";

/**
 * POST /api/attempts/[attemptId]/answers
 *
 * Stores the first answer for a question and returns that question's reveal.
 * A repeat submission is accepted but does not overwrite the stored answer.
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

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = parseWithSchema(SubmitAnswerRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await submitAnswer(createSupabaseAttemptStore(admin.admin), {
      userId: auth.user.id,
      attemptId: parsedId.data,
      questionId: parsed.value.questionId,
      selectedOptionId: parsed.value.selectedOptionId,
    });
    return jsonOk(result);
  } catch (error) {
    return attemptErrorResponse(error);
  }
}
