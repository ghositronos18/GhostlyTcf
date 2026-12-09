import {
  jsonError,
  jsonOk,
  isSameOrigin,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import {
  attemptErrorResponse,
  requireAdminClient,
  requireApiUser,
} from "@/lib/api/guards";
import { StartAttemptRequestSchema } from "@/lib/attempts/schemas";
import { startAttempt } from "@/lib/attempts/service";
import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";
import { cookies } from "next/headers";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";
import { startGuestPractice } from "@/lib/guest/practice";

/**
 * POST /api/attempts
 *
 * Starts (or resumes) a Listening/Reading attempt for the signed-in user.
 * The response contains the public test and no hidden answer material.
 */
export async function POST(request: Request) {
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

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = parseWithSchema(StartAttemptRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  if ("response" in auth) {
    let signed: string | undefined;
    try {
      signed = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
    } catch {
      return auth.response;
    }
    const token = signed ? verifySignedGuestCookie(signed) : null;
    const hash = token ? guestTokenHash(token) : null;
    if (!hash) return jsonError(401, "unauthenticated", "Sign in or create a guest trial to continue.");

    try {
      const store = createSupabaseAttemptStore(admin.admin);
      const test = await store.findPublishedTest(parsed.value.testId);
      if (!test || !test.isGuestEligible) return jsonError(404, "test_not_found", "This test is not available.");
      const view = await startGuestPractice(admin.admin, hash, test);
      return jsonOk(view, 201);
    } catch (error) {
      if (error instanceof Error && error.message === "trial_limit_reached") {
        return jsonError(403, "trial_limit_reached", "Create a Free Account to Continue & Save Your Progress.");
      }
      if (error instanceof Error && error.message === "guest_session_expired") {
        return jsonError(410, "guest_session_expired", "The guest trial session has expired.");
      }
      return jsonError(503, "storage_error", "Guest practice is temporarily unavailable.");
    }
  }

  try {
    const view = await startAttempt(createSupabaseAttemptStore(admin.admin), {
      userId: auth.user.id,
      testId: parsed.value.testId,
    });
    return jsonOk(view, view.resumed ? 200 : 201);
  } catch (error) {
    return attemptErrorResponse(error);
  }
}
