import { requireApiUser } from "@/lib/api/guards";
import { jsonError, jsonOk } from "@/lib/api/http";
import { getPublishedWritingModelAnswer } from "@/lib/content/writing";
import { WritingModelAnswerResponseSchema } from "@/lib/writing/schemas";

export const dynamic = "force-dynamic";

/**
 * GET /api/writing/prompts/[promptId]/model-answer
 *
 * The only surface that returns the hidden model answer. Auth is checked before
 * any content lookup, the response is `no-store` (via `jsonOk`), and the body
 * contains exactly the prompt id, the answer text, and the constant
 * `learningExample` flag — never a database row or content metadata.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ promptId: string }> },
) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const { promptId } = await params;

  if (!promptId || promptId.length > 120) {
    return jsonError(404, "not_found", "This prompt is not available.");
  }

  const answer = await getPublishedWritingModelAnswer(promptId);
  if (!answer) {
    return jsonError(404, "not_found", "This prompt is not available.");
  }

  const body = WritingModelAnswerResponseSchema.parse({
    promptId: answer.promptId,
    modelAnswerFr: answer.modelAnswerFr,
    learningExample: true,
  });

  return jsonOk(body);
}
