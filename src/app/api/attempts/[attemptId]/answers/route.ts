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
import { cookies } from "next/headers";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";
import { submitGuestAnswer } from "@/lib/guest/practice";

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
      const result = await submitGuestAnswer(admin.admin, hash, test, parsed.value.questionId, parsed.value.selectedOptionId);
      return jsonOk(result);
    } catch (error) {
      if (error instanceof Error && error.message === "invalid_option") return jsonError(400, "invalid_option", "The selected option is not valid for this question.");
      if (error instanceof Error && error.message === "question_not_in_test") return jsonError(400, "question_not_in_test", "That question does not belong to this test.");
      if (error instanceof Error && error.message === "attempt_completed") return jsonError(409, "attempt_completed", "This attempt is already completed.");
      return jsonError(503, "storage_error", "Guest practice is temporarily unavailable.");
    }
  }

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
