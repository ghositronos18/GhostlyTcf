import { requireAdminApi, adminNotFoundResponse, isAdminEmail } from "@/lib/admin/auth";
import { LISTENING_AUDIO_MISSING_REASON } from "@/lib/admin/publishing";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";
import type { SupabaseClient } from "@supabase/supabase-js";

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
  const pending: { id: string; expectedVersion: number }[] = [];

  // Normalise the request first so malformed and duplicated entries never reach
  // the RPC, and so the Listening pre-check can run as a single query.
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
    pending.push({ id, expectedVersion });
  }

  // A draft Listening question without `audio_object_key` cannot be published:
  // the RPC rejects it with `validation_failure` for the same reason. Detecting
  // it up front turns "publish 20" into an honest partial success — the items
  // that can publish do, and the audio-less rows are reported instead of
  // producing avoidable RPC work and audit churn.
  //
  // A failed pre-check fails the whole request closed: a partial answer here
  // would let audio-less rows reach the RPC as opaque failures, so the caller
  // gets a retryable 503 and no RPC is invoked.
  const precheck = await findListeningRowsMissingAudio(
    admin,
    pending.map((item) => item.id),
  );
  if (!precheck.ok) {
    return jsonError(503, "storage_error", "Admin database unavailable.");
  }
  const missingListeningAudio = precheck.missing;

  // Sequential on purpose: each RPC takes a row lock and writes an audit row.
  // 20 items stays well inside the request timeout and keeps audit order stable.
  for (const { id, expectedVersion } of pending) {
    if (missingListeningAudio.has(id)) {
      validationFailures.push({ id, reason: LISTENING_AUDIO_MISSING_REASON });
      continue;
    }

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

/**
 * Finds draft Listening questions in the selection that have no audio key.
 *
 * This is a pre-check, not the security boundary: the publish RPC still
 * enforces the same rule. A lookup failure is reported as `ok: false` so the
 * route aborts with a 503 instead of guessing — silently returning "nothing
 * missing" would let audio-less rows reach the RPC and surface as opaque
 * failures.
 */
async function findListeningRowsMissingAudio(
  admin: SupabaseClient,
  ids: string[],
): Promise<{ ok: true; missing: Set<string> } | { ok: false }> {
  const missing = new Set<string>();
  if (ids.length === 0) return { ok: true, missing };

  const { data, error } = await admin
    .from("questions")
    .select("id, module, status, audio_object_key")
    .in("id", ids);

  if (error) {
    console.error("[api/admin/questions/bulk-publish] pre-check failed", error.message);
    return { ok: false };
  }

  for (const raw of (data ?? []) as Record<string, unknown>[]) {
    const module = typeof raw.module === "string" ? raw.module : "";
    const status = typeof raw.status === "string" ? raw.status : "";
    const audioKey = typeof raw.audio_object_key === "string" ? raw.audio_object_key.trim() : "";

    if (module === "listening" && status === "draft" && !audioKey) {
      missing.add(String(raw.id));
    }
  }

  return { ok: true, missing };
}
