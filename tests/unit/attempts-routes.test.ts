import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  storeRef: { current: null as unknown },
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: hoisted.getAuthenticatedUser,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: hoisted.createAdminSupabaseClient,
}));

vi.mock("@/lib/attempts/supabase-store", () => ({
  createSupabaseAttemptStore: () => hoisted.storeRef.current,
}));

import { POST as completeRoute } from "@/app/api/attempts/[attemptId]/complete/route";
import { POST as answerRoute } from "@/app/api/attempts/[attemptId]/answers/route";
import { GET as getAttemptRoute } from "@/app/api/attempts/[attemptId]/route";
import { POST as startAttemptRoute } from "@/app/api/attempts/route";
import {
  AttemptViewSchema,
  SubmitAnswerResponseSchema,
} from "@/lib/attempts/schemas";
import type { AttemptStore } from "@/lib/attempts/store";
import {
  buildTest,
  createInMemoryAttemptStore,
} from "../support/in-memory-attempt-store";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER_USER = "00000000-0000-4000-8000-000000000002";

/** Typed loosely on purpose: the mock replaces the Supabase adapter wholesale. */
let store: AttemptStore;
let testId: string;

function jsonRequest(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function ctx(attemptId: string) {
  return { params: Promise.resolve({ attemptId }) };
}

async function signInAs(userId: string) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: { id: userId },
    supabaseConfigured: true,
  });
}

async function startAs(userId = USER): Promise<string> {
  await signInAs(userId);
  const response = await startAttemptRoute(
    jsonRequest("/api/attempts", { testId }),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { attempt: { id: string } };
  return body.attempt.id;
}

beforeEach(() => {
  const test = buildTest();
  testId = test.id;
  store = createInMemoryAttemptStore(test);
  hoisted.storeRef.current = store;
  hoisted.getAuthenticatedUser.mockReset();
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: { id: USER },
    supabaseConfigured: true,
  });
  hoisted.createAdminSupabaseClient.mockReset();
  hoisted.createAdminSupabaseClient.mockReturnValue({});
});

describe("POST /api/attempts", () => {
  it("returns 401 for a signed-out caller", async () => {
    hoisted.getAuthenticatedUser.mockResolvedValue({
      user: null,
      supabaseConfigured: true,
    });

    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId }),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(body.error.code).toBe("unauthenticated");
  });

  it("returns 503 when auth is not configured", async () => {
    hoisted.getAuthenticatedUser.mockResolvedValue({
      user: null,
      supabaseConfigured: false,
    });

    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId }),
    );

    expect(response.status).toBe(503);
  });

  it("returns 503 when the service-role client is not configured", async () => {
    hoisted.createAdminSupabaseClient.mockReturnValue(null);

    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId }),
    );

    expect(response.status).toBe(503);
  });

  it("rejects a cross-origin POST", async () => {
    const response = await startAttemptRoute(
      jsonRequest(
        "/api/attempts",
        { testId },
        { origin: "https://evil.example" },
      ),
    );

    expect(response.status).toBe(403);
  });

  it("returns 400 for a malformed body", async () => {
    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId: "", extra: true }),
    );

    expect(response.status).toBe(400);
  });

  it("starts an attempt with a cache-busting, leak-free payload", async () => {
    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId }),
    );
    const body = (await response.json()) as unknown;

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(AttemptViewSchema.safeParse(body).success).toBe(true);
    expect((body as { review: unknown }).review).toBeNull();
  });

  it("resumes an open attempt with a 200", async () => {
    const attemptId = await startAs();

    const response = await startAttemptRoute(
      jsonRequest("/api/attempts", { testId }),
    );
    const body = (await response.json()) as {
      attempt: { id: string };
      resumed: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.attempt.id).toBe(attemptId);
    expect(body.resumed).toBe(true);
  });
});

describe("GET /api/attempts/[attemptId]", () => {
  it("returns the caller's attempt", async () => {
    const attemptId = await startAs();

    const response = await getAttemptRoute(
      new Request(`http://localhost/api/attempts/${attemptId}`),
      ctx(attemptId),
    );

    expect(response.status).toBe(200);
    expect(AttemptViewSchema.safeParse(await response.json()).success).toBe(true);
  });

  it("returns 404 for a malformed attempt id", async () => {
    const response = await getAttemptRoute(
      new Request("http://localhost/api/attempts/nope"),
      ctx("nope"),
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 for another user's attempt", async () => {
    const attemptId = await startAs();
    await signInAs(OTHER_USER);

    const response = await getAttemptRoute(
      new Request(`http://localhost/api/attempts/${attemptId}`),
      ctx(attemptId),
    );

    expect(response.status).toBe(404);
  });
});

describe("POST /api/attempts/[attemptId]/answers", () => {
  it("stores an answer and returns the reveal", async () => {
    const attemptId = await startAs();

    const response = await answerRoute(
      jsonRequest(`/api/attempts/${attemptId}/answers`, {
        questionId: "q1",
        selectedOptionId: "b",
      }),
      ctx(attemptId),
    );
    const body = (await response.json()) as unknown;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(SubmitAnswerResponseSchema.safeParse(body).success).toBe(true);
  });

  it("returns 400 for an invalid selection body", async () => {
    const attemptId = await startAs();

    const response = await answerRoute(
      jsonRequest(`/api/attempts/${attemptId}/answers`, {
        questionId: "q1",
      }),
      ctx(attemptId),
    );

    expect(response.status).toBe(400);
  });
});

describe("POST /api/attempts/[attemptId]/complete", () => {
  it("refuses completion while questions are unanswered", async () => {
    const attemptId = await startAs();

    const response = await completeRoute(
      jsonRequest(`/api/attempts/${attemptId}/complete`, {}),
      ctx(attemptId),
    );
    const body = (await response.json()) as {
      error: { code: string; details?: unknown };
    };

    expect(response.status).toBe(409);
    expect(body.error.code).toBe("unanswered_questions");
    expect(body.error.details).toEqual({
      questionIds: ["q1", "q2", "q3"],
      questionNumbers: [1, 2, 3],
    });
  });

  it("completes a fully answered attempt", async () => {
    const attemptId = await startAs();

    for (const questionId of ["q1", "q2", "q3"]) {
      const answered = await answerRoute(
        jsonRequest(`/api/attempts/${attemptId}/answers`, {
          questionId,
          selectedOptionId: "a",
        }),
        ctx(attemptId),
      );
      expect(answered.status).toBe(200);
    }

    const response = await completeRoute(
      jsonRequest(`/api/attempts/${attemptId}/complete`, {}),
      ctx(attemptId),
    );
    const body = (await response.json()) as {
      attempt: { status: string; score: number };
      review: unknown[] | null;
    };

    expect(response.status).toBe(200);
    expect(AttemptViewSchema.safeParse(body).success).toBe(true);
    expect(body.attempt.status).toBe("completed");
    expect(body.attempt.score).toBe(3);
    expect(body.review).toHaveLength(3);
  });
});
