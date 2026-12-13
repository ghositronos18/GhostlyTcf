import {
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { getPublishedWritingModelAnswer } from "@/lib/content/writing";
import { writingAttemptErrorResponse } from "@/lib/writing-attempts/api";
import { WritingAttemptIdSchema } from "@/lib/writing-attempts/schemas";
import { requireSubmittedWritingAttempt } from "@/lib/writing-attempts/service";
import { createSupabaseWritingAttemptStore } from "@/lib/writing-attempts/supabase-store";
import { WritingModelAnswerResponseSchema } from "@/lib/writing/schemas";

export const dynamic = "force-dynamic";

/**
 * GET /api/writing-attempts/[attemptId]/model-answer
 *
 * The only surface that returns a Writing model answer for an attempt.
 *
 * Order matters: the caller must own an attempt for the exact prompt/version
 * and must have submitted it (403 otherwise, 404 for someone else's or an
 * unknown id), then the prompt must still be published (404), and only then is
 * the answer read. The body is exactly prompt id, answer, and the constant
 * `learningExample` flag — never a database row or content metadata.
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

  const store = createSupabaseWritingAttemptStore(admin.admin);

  try {
    const attempt = await requireSubmittedWritingAttempt(store, {
      userId: auth.user.id,
      attemptId: parsedId.data,
    });

    const prompt = await store.findPublishedPrompt(
      attempt.promptId,
      attempt.contentVersion,
    );
    if (!prompt) {
      return jsonError(404, "not_found", "This prompt is not available.");
    }

    const answer = await getPublishedWritingModelAnswer(attempt.promptId);
    if (!answer) {
      return jsonError(404, "not_found", "This prompt is not available.");
    }

    const body = WritingModelAnswerResponseSchema.parse({
      promptId: answer.promptId,
      modelAnswerFr: answer.modelAnswerFr,
      learningExample: true,
    });

    return jsonOk(body);
  } catch (error) {
    return writingAttemptErrorResponse(error);
  }
}
