import { NextResponse } from "next/server";

import { jsonError } from "@/lib/api/http";
import { WritingAttemptError } from "./service";

/**
 * Converts Writing-attempt domain failures into safe API errors.
 *
 * Unexpected failures are logged server-side and returned as a generic message:
 * no database details, draft text, or model answer ever reach the client
 * through an error body.
 */
export function writingAttemptErrorResponse(error: unknown): NextResponse {
  if (error instanceof WritingAttemptError) {
    return jsonError(error.status, error.code, error.message, error.details);
  }

  console.error("[api/writing-attempts] unexpected error", error);
  return jsonError(
    500,
    "internal_error",
    "Something went wrong. Please try again.",
  );
}
