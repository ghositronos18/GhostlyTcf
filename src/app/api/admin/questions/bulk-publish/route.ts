import { requireAdminApi, adminNotFoundResponse, isAdminEmail } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

/** Maximum items per publication operation (PRD §7.3). */
const MAX_ITEMS = 20;

/** Shape returned by the publish_question_with_audit RPC (snake_case jsonb). */
interface PublishRpcResult {
  status?: "success" | "already_applied" | "stale" | "validation_failure" | "locked" | "not_found";
  reason?: string;
  version?: number;
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError(403, "cross_origin_request", "Cross-origin requests are not allowed.");
  }

  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();

  const adminEmail = (adminUser.email ?? "").trim();
  if (!adminEmail || !isAdminEmail(adminEmail)) return adminNotFoundResponse();

  const body = await readJsonBody(request, 20_000);
  if (!body.ok) return body.response;
  const value = (body.value ?? {}) as Record<string, unknown>;

  // Bulk unpublishing is out of scope: this endpoint only ever publishes.
  if ("status" in value) {
    return jsonError(
      400,
      "invalid_request",
      "Bulk publish only publishes drafts. Unpublish items one at a time.",
    );
  }

  const rawItems = value.items;
  if (!Array.isArray(rawItems)) {
    return jsonError(400, "invalid_request", "items is required.");
  }
  if (rawItems.length === 0) {
    return jsonError(400, "invalid_request", "Select at least one draft to publish.");
  }
  if (rawItems.length > MAX_ITEMS) {
    return jsonError(422, "bulk_limit", `Select max ${MAX_ITEMS} to publish at once.`);
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503, "storage_error", "Admin database unavailable.");

  const successfullyPublished: string[] = [];
  const validationFailures: { id: string; reason: string }[] = [];
  const otherFailures: { id: string; reason: string }[] = [];
  const seen = new Set<string>();

  // Sequential on purpose: each RPC takes a row lock and writes an audit row.
  // 20 items stays well inside the request timeout and keeps audit order stable.
  for (const raw of rawItems) {
    const entry = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const id = entry && typeof entry.id === "string" ? entry.id : "";
    const expectedVersion =
      entry && typeof entry.expectedVersion === "number" ? entry.expectedVersion : Number.NaN;

    if (!id || !Number.isInteger(expectedVersion) || expectedVersion < 1) {
      otherFailures.push({ id: id || "unknown", reason: "Expected version is required." });
      continue;
    }
    if (seen.has(id)) {
      // Silences duplicate transitions and duplicate audit rows from one request.
      otherFailures.push({ id, reason: "Duplicate item in request." });
      continue;
    }
    seen.add(id);

    const { data, error } = await admin.rpc("publish_question_with_audit", {
      p_question_id: id,
      p_expected_version: expectedVersion,
      p_target_status: "published",
      p_admin_email: adminEmail,
    });

    if (error) {
      otherFailures.push({ id, reason: "Other operation failure." });
      continue;
    }

    const result = (data ?? {}) as PublishRpcResult;

    switch (result.status) {
      case "success":
      case "already_applied":
        // A retry of an already-applied transition is a success, not a failure.
        successfullyPublished.push(id);
        break;
      case "validation_failure":
        validationFailures.push({ id, reason: result.reason ?? "Failed publication validation." });
        break;
      case "stale":
        otherFailures.push({ id, reason: "Content changed, reload and retry." });
        break;
      case "locked":
        otherFailures.push({ id, reason: result.reason ?? "Item is locked." });
        break;
      case "not_found":
        otherFailures.push({ id, reason: "Question not found." });
        break;
      default:
        otherFailures.push({ id, reason: "Other operation failure." });
    }
  }

  return jsonOk({
    successfullyPublished,
    validationFailures,
    otherFailures,
    counts: {
      success: successfullyPublished.length,
      validation: validationFailures.length,
      other: otherFailures.length,
    },
  });
}
