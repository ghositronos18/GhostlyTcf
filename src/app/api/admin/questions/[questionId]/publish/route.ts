import { requireAdminApi, adminNotFoundResponse, isAdminEmail } from "@/lib/admin/auth";
import { LISTENING_AUDIO_MISSING_REASON } from "@/lib/admin/publishing";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

/** Shape returned by the publish_question_with_audit RPC (snake_case jsonb). */
interface PublishRpcResult {
  status?: "success" | "already_applied" | "stale" | "validation_failure" | "locked" | "not_found";
  reason?: string;
  old_status?: string;
  new_status?: string;
  version?: number;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ questionId: string }> },
) {
  if (!isSameOrigin(request)) {
    return jsonError(403, "cross_origin_request", "Cross-origin requests are not allowed.");
  }

  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();

  // ADMIN_EMAILS is the only authorization source, and it is also the audit actor.
  // Re-assert it here so the audit row can never record a non-admin email.
  const adminEmail = (adminUser.email ?? "").trim();
  if (!adminEmail || !isAdminEmail(adminEmail)) return adminNotFoundResponse();

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const value = (body.value ?? {}) as Record<string, unknown>;

  const targetStatus = value.status;
  if (targetStatus !== "published" && targetStatus !== "draft") {
    return jsonError(400, "invalid_request", "Status must be draft or published.");
  }

  const expectedVersion = value.expectedVersion;
  if (
    typeof expectedVersion !== "number" ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    return jsonError(400, "invalid_request", "Expected version is required.");
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503, "storage_error", "Admin database unavailable.");

  const { questionId } = await params;

  // Status change + audit row happen inside one transaction in the RPC:
  // a failed audit insert rolls the status change back.
  const { data, error } = await admin.rpc("publish_question_with_audit", {
    p_question_id: questionId,
    p_expected_version: expectedVersion,
    p_target_status: targetStatus,
    p_admin_email: adminEmail,
  });
  if (error) return jsonError(503, "storage_error", "Could not update question.");

  const result = (data ?? {}) as PublishRpcResult;

  switch (result.status) {
    case "success":
    case "already_applied":
      // already_applied is a retry of a transition that already landed: no new
      // audit row was written, so report the persisted state, not a failure.
      return jsonOk({
        questionId,
        status: result.new_status ?? targetStatus,
        previousStatus: result.old_status ?? null,
        version: result.version ?? expectedVersion,
        alreadyApplied: result.status === "already_applied",
      });

    case "stale":
      return jsonError(409, "content_changed", "Content changed, reload and retry.");

    case "validation_failure":
      // The RPC returns the exact reason (e.g. "Listening audio is missing.");
      // the shared constant is the fallback so this route and the bulk route
      // can never drift on the wording.
      return jsonError(
        422,
        "validation_failure",
        result.reason ?? LISTENING_AUDIO_MISSING_REASON,
      );

    case "locked":
      return jsonError(409, "content_locked", result.reason ?? "This item is locked.");

    case "not_found":
      return jsonError(404, "question_not_found", "Question not found.");

    default:
      return jsonError(503, "storage_error", "Could not update question.");
  }
}
