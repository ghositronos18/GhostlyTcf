import type {
  AttemptView,
  SubmitAnswerResponse,
} from "./schemas";

/**
 * Typed fetch wrappers for the attempt endpoints.
 *
 * Every failure is normalised into `AttemptClientError` so UI code can branch on
 * a stable machine code instead of parsing prose from the server.
 */

export class AttemptClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AttemptClientError";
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

function toClientError(status: number, body: ApiErrorBody | null): AttemptClientError {
  const code = body?.error?.code ?? "request_failed";
  const message =
    body?.error?.message ?? "Something went wrong. Please try again.";
  return new AttemptClientError(status, code, message, body?.error?.details);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function send<T>(
  url: string,
  init: RequestInit,
): Promise<T> {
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
    throw new AttemptClientError(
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

export function startAttemptRequest(testId: string): Promise<AttemptView> {
  return send<AttemptView>("/api/attempts", {
    method: "POST",
    body: JSON.stringify({ testId }),
  });
}

export function getAttemptRequest(attemptId: string): Promise<AttemptView> {
  return send<AttemptView>(`/api/attempts/${encodeURIComponent(attemptId)}`, {
    method: "GET",
  });
}

export function submitAnswerRequest(
  attemptId: string,
  questionId: string,
  selectedOptionId: string,
): Promise<SubmitAnswerResponse> {
  return send<SubmitAnswerResponse>(
    `/api/attempts/${encodeURIComponent(attemptId)}/answers`,
    {
      method: "POST",
      body: JSON.stringify({ questionId, selectedOptionId }),
    },
  );
}

export function completeAttemptRequest(attemptId: string): Promise<AttemptView> {
  return send<AttemptView>(
    `/api/attempts/${encodeURIComponent(attemptId)}/complete`,
    { method: "POST" },
  );
}

/** Human-safe copy for the codes the runner can encounter. */
export function describeAttemptError(error: AttemptClientError): string {
  switch (error.code) {
    case "network_error":
      return "You appear to be offline. Reconnect and try again.";
    case "unanswered_questions":
      return "Answer every question before finishing.";
    case "attempt_completed":
      return "This attempt is already complete.";
    case "attempt_content_unavailable":
      return "This test was updated. Start a new attempt.";
    case "attempt_not_found":
      return "This attempt could not be found.";
    case "test_not_found":
      return "This test is not available.";
    case "unauthenticated":
      return "Sign in to continue.";
    case "service_unavailable":
      return "Practice is temporarily unavailable. Try again shortly.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}
