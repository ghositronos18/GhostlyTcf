import type { WritingAttemptView } from "./schemas";
import type { WritingModelAnswerResponse } from "@/lib/writing/schemas";

/**
 * Typed fetch wrappers for the Writing attempt endpoints.
 *
 * Every failure becomes a `WritingAttemptClientError` with a stable machine
 * code, so the editor never parses prose. The model answer is only requested
 * after submit via `fetchWritingAttemptModelAnswer`.
 */

export class WritingAttemptClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "WritingAttemptClientError";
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
): WritingAttemptClientError {
  const code = body?.error?.code ?? "request_failed";
  const message =
    body?.error?.message ?? "Something went wrong. Please try again.";
  return new WritingAttemptClientError(status, code, message, body?.error?.details);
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
    throw new WritingAttemptClientError(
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

export function startWritingAttemptRequest(
  promptId: string,
): Promise<WritingAttemptView> {
  return send<WritingAttemptView>("/api/writing-attempts", {
    method: "POST",
    body: JSON.stringify({ promptId }),
  });
}

export function getWritingAttemptRequest(
  attemptId: string,
): Promise<WritingAttemptView> {
  return send<WritingAttemptView>(
    `/api/writing-attempts/${encodeURIComponent(attemptId)}`,
    { method: "GET" },
  );
}

export function saveWritingDraftRequest(
  attemptId: string,
  answerText: string,
): Promise<WritingAttemptView> {
  return send<WritingAttemptView>(
    `/api/writing-attempts/${encodeURIComponent(attemptId)}/save`,
    { method: "POST", body: JSON.stringify({ answerText }) },
  );
}

export function submitWritingAttemptRequest(
  attemptId: string,
): Promise<WritingAttemptView> {
  return send<WritingAttemptView>(
    `/api/writing-attempts/${encodeURIComponent(attemptId)}/submit`,
    { method: "POST" },
  );
}

export function fetchWritingAttemptModelAnswer(
  attemptId: string,
): Promise<WritingModelAnswerResponse> {
  return send<WritingModelAnswerResponse>(
    `/api/writing-attempts/${encodeURIComponent(attemptId)}/model-answer`,
    { method: "GET" },
  );
}

/** Human-safe copy for the codes the editor can encounter. */
export function describeWritingAttemptError(
  error: WritingAttemptClientError,
): string {
  switch (error.code) {
    case "network_error":
      return "You appear to be offline. Reconnect and try again.";
    case "answer_required":
      return "Write an answer before submitting.";
    case "attempt_submitted":
      return "This attempt has already been submitted and can no longer be edited.";
    case "model_answer_locked":
      return "Submit your writing before viewing the model answer.";
    case "prompt_not_found":
    case "not_found":
      return "This prompt is not available.";
    case "attempt_not_found":
      return "This writing attempt could not be found.";
    case "unauthenticated":
      return "Sign in to continue.";
    case "service_unavailable":
      return "Writing practice is temporarily unavailable. Try again shortly.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}
