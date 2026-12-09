import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSameOrigin, jsonError, jsonOk } from "@/lib/api/http";
import { requireAdminClient } from "@/lib/api/guards";
import { createGuestToken, guestTokenHash, hmacIdentifier, signGuestCookieToken, GUEST_COOKIE_NAME, getGuestSecret } from "@/lib/guest/cookie";
import { getSupabaseServiceRoleKey, isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_origin_request", "Cross-origin requests are not allowed.");

  const missing: string[] = [];
  if (!getGuestSecret()) missing.push("GUEST_TOKEN_SECRET");
  if (!isSupabaseConfigured()) missing.push("NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!getSupabaseServiceRoleKey()) missing.push("SUPABASE_SERVICE_ROLE_KEY (or legacy SUPABASE_SECRET_KEY)");
  if (missing.length > 0) {
    if (process.env.NODE_ENV === "development") {
      console.error("[guest/session] guest_config_missing:", missing.join(", "));
    }
    return jsonError(503, "guest_config_missing", "Guest trial is not configured.");
  }

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const cookieStore = await cookies();
  const existing = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  let token: string;
  if (existing) {
    const { verifySignedGuestCookie } = await import("@/lib/guest/cookie");
    token = verifySignedGuestCookie(existing) ?? createGuestToken();
  } else {
    token = createGuestToken();
  }

  const hash = guestTokenHash(token);
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim() || "unknown-ip";
  const ipHash = hmacIdentifier(ip);
  if (!hash || !ipHash) return jsonError(503, "service_unavailable", "Guest trial is not configured.");

  const { data, error } = await admin.admin.rpc("create_guest_session", {
    p_token_hash: hash,
    p_ip_hash: ipHash,
  });
  if (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[guest/session] guest RPC failed:", error.code ?? "unknown", "RPC=create_guest_session");
    }
    return jsonError(503, "storage_error", "Guest trial is temporarily unavailable.");
  }

  const result = data as Record<string, unknown>;
  if (result.status === "rate_limited") return jsonError(429, "guest_session_rate_limited", "Too many guest sessions created from this network. Try again later.");
  if (result.status !== "created") return jsonError(400, "invalid_request", "The guest session could not be created.");

  const signed = signGuestCookieToken(token);
  if (!signed) return jsonError(503, "service_unavailable", "Guest trial is not configured.");

  const response = jsonOk({
    status: "active",
    expiresAt: result.expires_at,
    consumedModule: result.consumed_module ?? null,
    consumedTestId: null,
    writingViewedIds: Array.isArray(result.writing_viewed_ids) ? result.writing_viewed_ids : [],
  }, 201);
  response.cookies.set(GUEST_COOKIE_NAME, signed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
