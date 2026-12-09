import { cookies } from "next/headers";
import { requireApiUser, requireAdminClient } from "@/lib/api/guards";
import { isSameOrigin, jsonError, jsonOk } from "@/lib/api/http";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_origin_request", "Cross-origin requests are not allowed.");

  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const signed = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
  const token = signed ? verifySignedGuestCookie(signed) : null;
  const hash = token ? guestTokenHash(token) : null;
  if (!hash) return jsonError(400, "missing_guest_session", "No guest trial session is available to merge.");

  const { data, error } = await admin.admin.rpc("merge_guest_attempt", {
    p_token_hash: hash,
    p_user_id: auth.user.id,
  });
  if (error) return jsonError(503, "storage_error", "Guest progress could not be merged.");

  const result = data as Record<string, unknown>;
  if (result.status === "already_merged" || result.status === "merged") {
    return jsonOk({ status: "merged", attemptId: result.attempt_id });
  }
  if (result.status === "wrong_user") return jsonError(403, "wrong_user", "This guest session cannot be merged into this account.");
  if (result.status === "expired") return jsonError(410, "guest_session_expired", "The guest trial session has expired.");
  if (result.status === "nothing_to_merge") return jsonOk({ status: "skipped", attemptId: null });
  return jsonError(400, "missing_guest_session", "No guest trial session is available to merge.");
}
