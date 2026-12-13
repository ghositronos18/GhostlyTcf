import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  adminClient: { from: () => null },
  getPublishedWritingModelAnswer: vi.fn(),
  storeRef: { current: null as unknown },
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: hoisted.getAuthenticatedUser,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => hoisted.adminClient,
}));

vi.mock("@/lib/writing-attempts/supabase-store", () => ({
  createSupabaseWritingAttemptStore: () => hoisted.storeRef.current,
}));

vi.mock("@/lib/content/writing", () => ({
  getPublishedWritingModelAnswer: hoisted.getPublishedWritingModelAnswer,
}));

import { GET as getModelAnswerRoute } from "@/app/api/writing-attempts/[attemptId]/model-answer/route";
import { POST as saveRoute } from "@/app/api/writing-attempts/[attemptId]/save/route";
import { POST as submitRoute } from "@/app/api/writing-attempts/[attemptId]/submit/route";
import { GET as getAttemptRoute } from "@/app/api/writing-attempts/[attemptId]/route";
import { POST as startRoute } from "@/app/api/writing-attempts/route";
import type { WritingAttemptView } from "@/lib/writing-attempts/schemas";
import {
  createInMemoryWritingStore,
  type InMemoryWritingStore,
} from "../support/in-memory-writing-store";

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER_USER = "00000000-0000-4000-8000-000000000002";
const PROMPT_ID = "wr-t1-sample-01";

let store: InMemoryWritingStore;

function signIn(userId: string | null, configured = true) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: userId ? { id: userId } : null,
    supabaseConfigured: configured,
  });
}

function jsonRequest(
  path: string,
  body: unknown = {},
  headers: Record<string, string> = {},
): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function getRequest(path: string): Request {
  return new Request(`http://localhost${path}`, { method: "GET" });
}

function ctx(attemptId: string) {
  return { params: Promise.resolve({ attemptId }) };
}

async function startAs(userId = USER): Promise<WritingAttemptView> {
  signIn(userId);
  const response = await startRoute(
    jsonRequest("/api/writing-attempts", { promptId: PROMPT_ID }),
  );
  return (await response.json()) as WritingAttemptView;
}

beforeEach(() => {
  store = createInMemoryWritingStore();
  hoisted.storeRef.current = store;
  hoisted.getPublishedWritingModelAnswer.mockReset();
  hoisted.getPublishedWritingModelAnswer.mockResolvedValue({
    promptId: PROMPT_ID,
    modelAnswerFr: "Bonjour, je t'invite à ma fête samedi.",
  });
  signIn(USER);
});

describe("POST /api/writing-attempts", () => {
  it("starts a new attempt with 201 and resumes with 200", async () => {
    signIn(USER);

    const first = await startRoute(
      jsonRequest("/api/writing-attempts", { promptId: PROMPT_ID }),
    );
    const firstBody = (await first.json()) as WritingAttemptView;

    const second = await startRoute(
      jsonRequest("/api/writing-attempts", { promptId: PROMPT_ID }),
    );
    const secondBody = (await second.json()) as WritingAttemptView;

    expect(first.status).toBe(201);
    expect(firstBody.resumed).toBe(false);
    expect(firstBody.attempt.status).toBe("draft");
    expect(second.status).toBe(200);
    expect(secondBody.resumed).toBe(true);
    expect(secondBody.attempt.id).toBe(firstBody.attempt.id);
    expect(store.createCount).toBe(1);
    // The start payload never carries the model answer.
    expect(JSON.stringify(firstBody)).not.toContain("modelAnswerFr");
  });

  it("returns 404 when the prompt is not published", async () => {
    store.setPublished(false);
    signIn(USER);

    const response = await startRoute(
      jsonRequest("/api/writing-attempts", { promptId: PROMPT_ID }),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("prompt_not_found");
  });

  it("rejects a signed-out caller with 401", async () => {
    signIn(null);
    const response = await startRoute(
      jsonRequest("/api/writing-attempts", { promptId: PROMPT_ID }),
    );
    expect(response.status).toBe(401);
  });
});

describe("draft save and submit lifecycle", () => {
  it("saves draft text and reports the word count", async () => {
    const view = await startAs();
    signIn(USER);

    const saved = await saveRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/save`, {
        answerText: "Bonjour, je voudrais réserver une table pour deux.",
      }),
      ctx(view.attempt.id),
    );
    const savedBody = (await saved.json()) as WritingAttemptView;

    expect(saved.status).toBe(200);
    expect(savedBody.review.answerText).toContain("réserver");
    expect(savedBody.wordCount).toBe(8);
    expect(savedBody.attempt.status).toBe("draft");
  });

  it("requires a non-empty answer to submit", async () => {
    const view = await startAs();
    signIn(USER);

    const response = await submitRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/submit`),
      ctx(view.attempt.id),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("answer_required");
  });

  it("locks the attempt on submit and rejects later saves", async () => {
    const view = await startAs();
    signIn(USER);

    await saveRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/save`, {
        answerText: "Je confirme ma présence à la fête.",
      }),
      ctx(view.attempt.id),
    );

    const submitted = await submitRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/submit`),
      ctx(view.attempt.id),
    );
    const submittedBody = (await submitted.json()) as WritingAttemptView;

    expect(submitted.status).toBe(200);
    expect(submittedBody.attempt.status).toBe("submitted");
    expect(submittedBody.attempt.submittedAt).not.toBeNull();
    expect(submittedBody.review.modelAnswerAvailable).toBe(true);

    const lateSave = await saveRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/save`, {
        answerText: "Texte modifié après coup.",
      }),
      ctx(view.attempt.id),
    );
    const lateBody = (await lateSave.json()) as { error: { code: string } };

    expect(lateSave.status).toBe(409);
    expect(lateBody.error.code).toBe("attempt_submitted");
  });

  it("does not expose another user's attempt", async () => {
    const view = await startAs();
    signIn(OTHER_USER);

    const response = await getAttemptRoute(
      getRequest(`/api/writing-attempts/${view.attempt.id}`),
      ctx(view.attempt.id),
    );

    expect(response.status).toBe(404);
  });
});

describe("GET /api/writing-attempts/[attemptId]/model-answer", () => {
  it("returns 403 before the attempt is submitted", async () => {
    const view = await startAs();
    signIn(USER);

    const response = await getModelAnswerRoute(
      getRequest(`/api/writing-attempts/${view.attempt.id}/model-answer`),
      ctx(view.attempt.id),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("model_answer_locked");
    expect(hoisted.getPublishedWritingModelAnswer).not.toHaveBeenCalled();
  });

  it("returns the model answer only after submit", async () => {
    const view = await startAs();
    signIn(USER);

    await saveRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/save`, {
        answerText: "Je serai là à dix-huit heures.",
      }),
      ctx(view.attempt.id),
    );
    await submitRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/submit`),
      ctx(view.attempt.id),
    );

    const response = await getModelAnswerRoute(
      getRequest(`/api/writing-attempts/${view.attempt.id}/model-answer`),
      ctx(view.attempt.id),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      promptId: PROMPT_ID,
      modelAnswerFr: "Bonjour, je t'invite à ma fête samedi.",
      learningExample: true,
    });
    expect(Object.keys(body).sort()).toEqual([
      "learningExample",
      "modelAnswerFr",
      "promptId",
    ]);
  });

  it("returns 404 when the prompt is no longer published", async () => {
    const view = await startAs();
    signIn(USER);
    await saveRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/save`, {
        answerText: "Je confirme.",
      }),
      ctx(view.attempt.id),
    );
    await submitRoute(
      jsonRequest(`/api/writing-attempts/${view.attempt.id}/submit`),
      ctx(view.attempt.id),
    );

    store.setPublished(false);

    const response = await getModelAnswerRoute(
      getRequest(`/api/writing-attempts/${view.attempt.id}/model-answer`),
      ctx(view.attempt.id),
    );

    expect(response.status).toBe(404);
    expect(hoisted.getPublishedWritingModelAnswer).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown attempt id", async () => {
    signIn(USER);
    const response = await getModelAnswerRoute(
      getRequest(
        "/api/writing-attempts/00000000-0000-4000-8000-0000000000ff/model-answer",
      ),
      ctx("00000000-0000-4000-8000-0000000000ff"),
    );
    expect(response.status).toBe(404);
  });
});
