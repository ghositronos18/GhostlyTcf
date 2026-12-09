import type {
  BookmarkItemType,
  BookmarkResponse,
  WritingModelAnswerResponse,
} from "./schemas";

/**
 * Typed fetch wrappers for the Writing library endpoints.
 *
 * Mirrors the attempt client: every failure becomes a `WritingClientError` with
 * a stable machine code, so the UI never has to parse prose.
 */

export class WritingClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "WritingClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

function toClientError(
  status: number,
  body: ApiErrorBody | null,
): WritingClientError {
  const code = body?.error?.code ?? "request_failed";
  const message =
    body?.error?.message ?? "Something went wrong. Please try again.";
  return new WritingClientError(status, code, message, body?.error?.details);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new WritingClientError(
      0,
      "network_error",
      "You appear to be offline. Check your connection and retry.",
    );
  }

  const body = await readJson(response);

  if (!response.ok) {
    throw toClientError(response.status, body as ApiErrorBody | null);
  }

  return body as T;
}

export function fetchModelAnswer(
  promptId: string,
): Promise<WritingModelAnswerResponse> {
  return send<WritingModelAnswerResponse>(
    `/api/writing/prompts/${encodeURIComponent(promptId)}/model-answer`,
    { method: "GET" },
  );
}

export function setBookmarkRequest(
  itemType: BookmarkItemType,
  itemId: string,
  bookmarked: boolean,
): Promise<BookmarkResponse> {
  return send<BookmarkResponse>("/api/bookmarks", {
    method: bookmarked ? "POST" : "DELETE",
    body: JSON.stringify({ itemType, itemId }),
  });
}

/** Human-safe copy for the codes the library can encounter. */
export function describeWritingError(error: WritingClientError): string {
  switch (error.code) {
    case "network_error":
      return "You appear to be offline. Check your connection and retry.";
    case "unauthenticated":
      return "Sign in to continue.";
    case "not_found":
      return "This prompt is not available.";
    case "service_unavailable":
      return "Writing practice is temporarily unavailable. Try again shortly.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}
