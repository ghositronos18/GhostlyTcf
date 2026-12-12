import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";

import { requireAdminClient, requireApiUser } from "@/lib/api/guards";
import {
  isSameOrigin,
  jsonError,
  jsonOk,
  parseWithSchema,
  readJsonBody,
} from "@/lib/api/http";
import { AttemptIdSchema } from "@/lib/attempts/schemas";
import {
  GUEST_COOKIE_NAME,
  guestTokenHash,
  verifySignedGuestCookie,
} from "@/lib/guest/cookie";

/**
 * POST /api/listening/audio-url
 *
 * Resolves one private Listening recording to a short-lived signed URL.
 *
 * The `listening-audio` bucket is private and has no client policies: anon and
 * authenticated callers cannot read objects directly, and the storage key never
 * becomes a public URL. This route is the only path from a browser to the
 * audio. A signed URL is minted only when every one of these holds:
 *
 *  1. the caller is identified — a signed-in session, or a valid signed guest
 *     cookie (a guest can only hold that cookie after a guest trial was
 *     created);
 *  2. `attemptId` is an attempt that belongs to that caller — a `test_attempts`
 *     row whose `user_id` matches, or the `guest_sessions` row the cookie's
 *     token hashes to (the guest attempt lives inside `guest_attempt` jsonb);
 *  3. the attempt is still playable (`in_progress` or `completed`), and the
 *     requested key is a Listening question of *that attempt's* `test_id` and
 *     `content_version`.
 *
 * The key is never trusted on its own, and every rejection — foreign attempt,
 * wrong test, unknown key — returns the same 404 so the endpoint cannot be used
 * to probe which objects exist. Success returns only `{ url }`; never the
 * object key, bucket name, or row data.
 *
 * An attempt's own `content_version` wins over "currently published": an
 * attempt is only created from a published test, so binding to it keeps old
 * attempts playing their original clip even after a newer version ships.
 */

export const dynamic = "force-dynamic";

const AUDIO_BUCKET = "listening-audio";
/** Short enough to keep links from travelling, long enough for one clip. */
const SIGNED_URL_TTL_SECONDS = 900;

const AudioUrlRequestSchema = z.object({
  attemptId: AttemptIdSchema,
  audioObjectKey: z.string().trim().min(1).max(512),
});

interface AttemptScope {
  testId: string;
  contentVersion: string;
}

type AttemptLookup =
  | { outcome: "ok"; scope: AttemptScope }
  | { outcome: "not_found" }
  | { outcome: "error" };

function audioNotFound() {
  return jsonError(404, "audio_not_found", "This audio is not available.");
}

function isPlayableStatus(value: unknown): boolean {
  return value === "in_progress" || value === "completed";
}

function nonEmptyString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Signed-in ownership: the row must match both the id and the caller's id. */
async function findSignedInAttempt(
  admin: SupabaseClient,
  attemptId: string,
  userId: string,
): Promise<AttemptLookup> {
  const { data, error } = await admin
    .from("test_attempts")
    .select("id, test_id, content_version, status")
    .eq("id", attemptId)
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("[api/listening/audio-url] attempt lookup failed", error.message);
    return { outcome: "error" };
  }
  if (!data) return { outcome: "not_found" };

  const row = data as Record<string, unknown>;
  if (!isPlayableStatus(row.status)) return { outcome: "not_found" };

  const testId = nonEmptyString(row.test_id);
  const contentVersion = nonEmptyString(row.content_version);
  if (!testId || !contentVersion) return { outcome: "not_found" };

  return { outcome: "ok", scope: { testId, contentVersion } };
}

/**
 * Guest ownership: the signed cookie's token hash selects the session row, and
 * the presented attempt id must be that row's id *and* the id recorded inside
 * `guest_attempt`. In-progress guest practice lives in `guest_sessions`, not in
 * `test_attempts`, so this is the only ownership proof for it.
 */
async function findGuestAttempt(
  admin: SupabaseClient,
  attemptId: string,
  tokenHash: string,
): Promise<AttemptLookup> {
  const { data, error } = await admin.rpc("guest_session_status", {
    p_token_hash: tokenHash,
  });

  if (error) {
    console.error("[api/listening/audio-url] guest lookup failed", error.message);
    return { outcome: "error" };
  }

  const result = (data ?? {}) as Record<string, unknown>;
  // `guest_session_status` also reports `expired` and `missing`; neither may
  // play audio, and both stay indistinguishable from any other 404.
  if (result.status !== "active") return { outcome: "not_found" };

  const sessionId = nonEmptyString(result.session_id);
  if (sessionId.toLowerCase() !== attemptId.toLowerCase()) {
    return { outcome: "not_found" };
  }

  const attempt = result.guest_attempt as Record<string, unknown> | null;
  if (!attempt || typeof attempt !== "object") return { outcome: "not_found" };

  if (nonEmptyString(attempt.id).toLowerCase() !== attemptId.toLowerCase()) {
    return { outcome: "not_found" };
  }
  if (!isPlayableStatus(attempt.status)) return { outcome: "not_found" };

  const testId = nonEmptyString(attempt.testId);
  const contentVersion = nonEmptyString(attempt.contentVersion);
  if (!testId || !contentVersion) return { outcome: "not_found" };

  return { outcome: "ok", scope: { testId, contentVersion } };
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return jsonError(
      403,
      "cross_origin_request",
      "Cross-origin requests are not allowed.",
    );
  }

  const auth = await requireApiUser();

  let userId: string | null = null;
  let guestTokenHashValue: string | null = null;

  if ("response" in auth) {
    // Guests never sign in, so a valid signed guest cookie is the second
    // accepted credential. Without one the request stays unauthenticated.
    let signed: string | undefined;
    try {
      signed = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
    } catch {
      return auth.response;
    }
    const token = signed ? verifySignedGuestCookie(signed) : null;
    guestTokenHashValue = token ? guestTokenHash(token) : null;
    if (!guestTokenHashValue) {
      return jsonError(
        401,
        "unauthenticated",
        "Sign in or create a guest trial to listen.",
      );
    }
  } else {
    userId = auth.user.id;
  }

  const admin = requireAdminClient();
  if ("response" in admin) return admin.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = parseWithSchema(AudioUrlRequestSchema, body.value);
  if (!parsed.ok) return parsed.response;

  const { attemptId, audioObjectKey } = parsed.value;

  const lookup =
    userId !== null
      ? await findSignedInAttempt(admin.admin, attemptId, userId)
      : await findGuestAttempt(
          admin.admin,
          attemptId,
          guestTokenHashValue as string,
        );

  if (lookup.outcome === "error") {
    return jsonError(503, "storage_error", "Audio is temporarily unavailable.");
  }
  if (lookup.outcome === "not_found") return audioNotFound();

  // The key must belong to a Listening question of this attempt's test and
  // content version. Drafts, non-audio questions, other tests, and keys that
  // exist only in storage are all rejected alike.
  const { data: question, error: questionError } = await admin.admin
    .from("questions")
    .select("id")
    .eq("audio_object_key", audioObjectKey)
    .eq("module", "listening")
    .eq("test_id", lookup.scope.testId)
    .eq("content_version", lookup.scope.contentVersion)
    .limit(1)
    .maybeSingle();

  if (questionError) {
    console.error("[api/listening/audio-url] question lookup failed", questionError.message);
    return jsonError(503, "storage_error", "Audio is temporarily unavailable.");
  }
  if (!question) return audioNotFound();

  const { data: signed, error: signError } = await admin.admin.storage
    .from(AUDIO_BUCKET)
    .createSignedUrl(audioObjectKey, SIGNED_URL_TTL_SECONDS);

  if (signError || !signed?.signedUrl) {
    console.error("[api/listening/audio-url] signing failed", signError?.message);
    return jsonError(503, "storage_error", "Audio is temporarily unavailable.");
  }

  return jsonOk({ url: signed.signedUrl });
}
