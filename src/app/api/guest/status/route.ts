import { cookies } from "next/headers";
import { jsonError, jsonOk } from "@/lib/api/http";
import { requireAdminClient } from "@/lib/api/guards";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";

export const dynamic = "force-dynamic";

export async function GET() {
  const cookieStore = await cookies();
  const signed = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  const token = signed ? verifySignedGuestCookie(signed) : null;
  const hash = token ? guestTokenHash(token) : null;
  if (!hash) return jsonOk({ status: "missing" });

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const { data, error } = await admin.admin.rpc("guest_session_status", { p_token_hash: hash });
  if (error) return jsonError(503, "storage_error", "Guest status is temporarily unavailable.");

  const result = data as Record<string, unknown>;
  if (result.status === "expired") return jsonOk({ status: "expired", expiresAt: result.expires_at });
  if (result.status !== "active") return jsonOk({ status: "missing" });

  const attempt = result.guest_attempt as Record<string, unknown> | null;
  return jsonOk({
    status: "active",
    expiresAt: result.expires_at,
    consumedModule: result.consumed_module ?? null,
    consumedTestId: result.consumed_test_id ?? null,
    writingViewedIds: Array.isArray(result.writing_viewed_ids) ? result.writing_viewed_ids : [],
    isCompleted: Boolean(result.is_completed),
    hasListeningReadingAttempt: Boolean(attempt?.testId),
  });
}
