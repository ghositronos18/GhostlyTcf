import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { AttemptError } from "@/lib/attempts/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";

/**
 * Shared auth/config guards for the JSON API routes.
 *
 * Attempts are authenticated-user-only in Step 6 (`test_attempts.user_id` is
 * NOT NULL). Guest scoring stays client-side until the Step 3 merge flow, so
 * there is no anonymous branch here.
 */

export type Guard<T> = T | { response: NextResponse };

export async function requireApiUser(): Promise<Guard<{ user: User }>> {
  const { user, supabaseConfigured } = await getAuthenticatedUser();

  if (!supabaseConfigured) {
    return {
      response: jsonError(
        503,
        "service_unavailable",
        "Authentication is not configured.",
      ),
    };
  }

  if (!user) {
    return {
      response: jsonError(401, "unauthenticated", "Sign in to continue."),
    };
  }

  return { user };
}

export function requireAdminClient(): Guard<{ admin: SupabaseClient }> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      response: jsonError(
        503,
        "service_unavailable",
        "The practice service is not configured.",
      ),
    };
  }
  return { admin };
}

/**
 * Converts domain failures into safe API errors. Unexpected failures are logged
 * server-side and returned as a generic message: no database details, content
 * payloads, or answer material ever reach the client through an error.
 */
export function attemptErrorResponse(error: unknown): NextResponse {
  if (error instanceof AttemptError) {
    return jsonError(error.status, error.code, error.message, error.details);
  }

  console.error("[api/attempts] unexpected error", error);
  return jsonError(
    500,
    "internal_error",
    "Something went wrong. Please try again.",
  );
}
