import { NextResponse } from "next/server";

import type { ZodType } from "zod";

/**
 * Small helpers shared by the JSON API routes.
 *
 * Every response is `Cache-Control: no-store`: attempts and reveals are
 * per-user data and must never land in a shared cache. Errors carry a stable
 * machine code plus a safe human message — never database details, content
 * payloads, or answer keys.
 */

const NO_STORE = { "Cache-Control": "no-store" } as const;

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function jsonOk<T>(body: T, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  const body: ApiErrorBody = {
    error: details === undefined ? { code, message } : { code, message, details },
  };
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export type JsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; response: NextResponse };

/**
 * Reads a JSON request body with a hard size ceiling (PRD §11.3 request size
 * limits). `content-length` is checked first so oversized uploads are rejected
 * before buffering; the decoded length is checked again because the header can
 * lie or be absent.
 */
export async function readJsonBody(
  request: Request,
  maxBytes = 4_096,
): Promise<JsonBodyResult> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      response: jsonError(413, "payload_too_large", "Request body is too large."),
    };
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonError(400, "invalid_json", "Request body could not be read."),
    };
  }

  if (raw.length > maxBytes) {
    return {
      ok: false,
      response: jsonError(413, "payload_too_large", "Request body is too large."),
    };
  }

  if (!raw.trim()) {
    return {
      ok: false,
      response: jsonError(400, "invalid_json", "A JSON object body is required."),
    };
  }

  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return {
      ok: false,
      response: jsonError(400, "invalid_json", "Request body must be valid JSON."),
    };
  }
}

/** Parses input and converts Zod failures into a safe 400 response. */
export function parseWithSchema<T>(
  schema: ZodType<T>,
  value: unknown,
): { ok: true; value: T } | { ok: false; response: NextResponse } {
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, value: result.data };

  const issue = result.error.issues[0];
  const path = issue?.path.length ? issue.path.join(".") : "body";
  return {
    ok: false,
    response: jsonError(
      400,
      "invalid_request",
      issue ? `${path}: ${issue.message}` : "Request body is invalid.",
    ),
  };
}

/**
 * CSRF guard for cookie-authenticated POSTs.
 *
 * Browsers send `Origin` on cross-site POSTs, so a present-and-mismatched
 * origin means the request did not come from our own page. Requests without an
 * `Origin` header (server-to-server, curl) carry no ambient browser cookies and
 * are therefore not a CSRF vector.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const host = request.headers.get("host");
  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
