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
import {
  SaveWritingDraftRequestSchema,
  WritingAttemptIdSchema,
} from "@/lib/writing-attempts/schemas";
import { saveWritingDraft } from "@/lib/writing-attempts/service";
import { createSupabaseWritingAttemptStore } from "@/lib/writing-attempts/supabase-store";

export const dynamic = "force-dynamic";

/**
 * POST /api/writing-attempts/[attemptId]/save
 *
 * Saves draft text for the signed-in owner. A submitted attempt is immutable:
 * the service rejects the write with 409 and the adapter's `status = 'draft'`
 * guard also makes the race against a concurrent submit safe.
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

  const body = await readJsonBody(request, 64_000);
  if (!body.ok) return body.response;

  const parsed = parseWithSchema(SaveWritingDraftRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  try {
    const view = await saveWritingDraft(
      createSupabaseWritingAttemptStore(admin.admin),
      {
        userId: auth.user.id,
        attemptId: parsedId.data,
        answerText: parsed.value.answerText,
      },
    );
    return jsonOk(view);
  } catch (error) {
    return writingAttemptErrorResponse(error);
  }
}
