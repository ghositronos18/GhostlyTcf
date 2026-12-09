import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  getPublishedWritingPromptById: vi.fn(),
  getPublishedWritingModelAnswer: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: hoisted.getAuthenticatedUser,
  createServerSupabaseClient: hoisted.createServerSupabaseClient,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => null,
}));

vi.mock("@/lib/content/writing", () => ({
  getPublishedWritingPromptById: hoisted.getPublishedWritingPromptById,
  getPublishedWritingModelAnswer: hoisted.getPublishedWritingModelAnswer,
}));

import { DELETE as deleteBookmark, POST as createBookmark } from "@/app/api/bookmarks/route";
import { GET as getModelAnswer } from "@/app/api/writing/prompts/[promptId]/model-answer/route";

const USER = "00000000-0000-4000-8000-000000000001";

interface BookmarkRow {
  user_id: string;
  item_type: string;
  item_id: string;
}

function createBookmarkClient(initial: BookmarkRow[] = []) {
  let rows = [...initial];
  let upsertError: unknown = null;
  let deleteError: unknown = null;

  const table = {
    async upsert(row: BookmarkRow) {
      if (upsertError) return { error: upsertError };
      const duplicate = rows.some(
        (existing) =>
          existing.user_id === row.user_id &&
          existing.item_type === row.item_type &&
          existing.item_id === row.item_id,
      );
      if (!duplicate) rows.push(row);
      return { error: null };
    },
    delete() {
      const filters: Array<[keyof BookmarkRow, string]> = [];
      const chain = {
        eq(column: keyof BookmarkRow, value: string) {
          filters.push([column, value]);
          return chain;
        },
        then(
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          if (!deleteError) {
            rows = rows.filter(
              (row) => !filters.every(([column, value]) => row[column] === value),
            );
          }
          return Promise.resolve({ error: deleteError }).then(resolve, reject);
        },
      };
      return chain;
    },
  };

  return {
    client: { from: () => table },
    get rows() {
      return rows;
    },
    setUpsertError(error: unknown) {
      upsertError = error;
    },
    setDeleteError(error: unknown) {
      deleteError = error;
    },
  };
}

function request(
  method: "POST" | "DELETE",
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/bookmarks", {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function signIn(userId: string | null, configured = true) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: userId ? { id: userId } : null,
    supabaseConfigured: configured,
  });
}

function publishedPrompt(id = "wr-t1-sample-01") {
  hoisted.getPublishedWritingPromptById.mockResolvedValue({
    dataSource: "supabase",
    contentVersion: "2026.12.07-starter",
    prompt: { id },
  });
}

function missingPrompt() {
  hoisted.getPublishedWritingPromptById.mockResolvedValue({
    dataSource: "supabase",
    contentVersion: "2026.12.07-starter",
    prompt: null,
  });
}

beforeEach(() => {
  hoisted.getAuthenticatedUser.mockReset();
  hoisted.createServerSupabaseClient.mockReset();
  hoisted.getPublishedWritingPromptById.mockReset();
  hoisted.getPublishedWritingModelAnswer.mockReset();

  signIn(USER);
  publishedPrompt();
});

describe("POST /api/bookmarks", () => {
  it("rejects a signed-out caller with 401", async () => {
    signIn(null);
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(body.error.code).toBe("unauthenticated");
    expect(store.rows).toHaveLength(0);
  });

  it("returns 503 when auth is not configured", async () => {
    signIn(null, false);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );

    expect(response.status).toBe(503);
  });

  it("rejects a cross-origin request with 403", async () => {
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await createBookmark(
      request(
        "POST",
        { itemType: "writing_prompt", itemId: "wr-t1-sample-01" },
        { origin: "https://evil.example" },
      ),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("cross_origin_request");
  });

  it("rejects an invalid body with 400", async () => {
    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt" }),
    );
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("invalid_request");
  });

  it("rejects an unknown item type with 400", async () => {
    const response = await createBookmark(
      request("POST", { itemType: "speaking_prompt", itemId: "x" }),
    );

    expect(response.status).toBe(400);
  });

  it("returns 404 when the prompt is not published", async () => {
    missingPrompt();
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-missing" }),
    );

    expect(response.status).toBe(404);
    expect(store.rows).toHaveLength(0);
  });

  it("adds the bookmark and returns a no-store response", async () => {
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );
    const body = (await response.json()) as {
      itemId: string;
      bookmarked: boolean;
    };

    expect(response.status).toBe(200);
    expect(body).toEqual({ itemId: "wr-t1-sample-01", bookmarked: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(store.rows).toEqual([
      {
        user_id: USER,
        item_type: "writing_prompt",
        item_id: "wr-t1-sample-01",
      },
    ]);
  });

  it("is idempotent across repeated adds", async () => {
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);
    const payload = { itemType: "writing_prompt", itemId: "wr-t1-sample-01" };

    const first = await createBookmark(request("POST", payload));
    const second = await createBookmark(request("POST", payload));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(store.rows).toHaveLength(1);
  });

  it("returns 503 when the user client is not configured", async () => {
    hoisted.createServerSupabaseClient.mockResolvedValue(null);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );

    expect(response.status).toBe(503);
  });

  it("maps a database failure to a generic 500 without leaking details", async () => {
    const store = createBookmarkClient();
    store.setUpsertError({ message: "relation bookmarks does not exist" });
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await createBookmark(
      request("POST", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );
    const body = (await response.json()) as { error: { message: string } };

    expect(response.status).toBe(500);
    expect(body.error.message).not.toContain("relation bookmarks");
  });
});

describe("DELETE /api/bookmarks", () => {
  it("removes an existing bookmark", async () => {
    const store = createBookmarkClient([
      { user_id: USER, item_type: "writing_prompt", item_id: "wr-t1-sample-01" },
    ]);
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await deleteBookmark(
      request("DELETE", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );
    const body = (await response.json()) as { bookmarked: boolean };

    expect(response.status).toBe(200);
    expect(body.bookmarked).toBe(false);
    expect(store.rows).toHaveLength(0);
  });

  it("is idempotent when the bookmark is already gone", async () => {
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await deleteBookmark(
      request("DELETE", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );

    expect(response.status).toBe(200);
    expect(store.rows).toHaveLength(0);
  });

  it("rejects a signed-out caller with 401", async () => {
    signIn(null);
    const store = createBookmarkClient();
    hoisted.createServerSupabaseClient.mockResolvedValue(store.client);

    const response = await deleteBookmark(
      request("DELETE", { itemType: "writing_prompt", itemId: "wr-t1-sample-01" }),
    );

    expect(response.status).toBe(401);
  });
});

describe("GET /api/writing/prompts/[promptId]/model-answer", () => {
  function ctx(promptId: string) {
    return { params: Promise.resolve({ promptId }) };
  }

  it("rejects a signed-out caller with 401 before any content lookup", async () => {
    signIn(null);

    const response = await getModelAnswer(
      new Request("http://localhost/api/writing/prompts/wr-t1-sample-01/model-answer"),
      ctx("wr-t1-sample-01"),
    );

    expect(response.status).toBe(401);
    expect(hoisted.getPublishedWritingModelAnswer).not.toHaveBeenCalled();
  });

  it("returns 503 when auth is not configured", async () => {
    signIn(null, false);

    const response = await getModelAnswer(
      new Request("http://localhost/api/writing/prompts/wr-t1-sample-01/model-answer"),
      ctx("wr-t1-sample-01"),
    );

    expect(response.status).toBe(503);
  });

  it("returns 404 for an over-long prompt id", async () => {
    const response = await getModelAnswer(
      new Request("http://localhost/api/writing/prompts/x/model-answer"),
      ctx("x".repeat(121)),
    );

    expect(response.status).toBe(404);
    expect(hoisted.getPublishedWritingModelAnswer).not.toHaveBeenCalled();
  });

  it("returns 404 when the prompt has no published answer", async () => {
    hoisted.getPublishedWritingModelAnswer.mockResolvedValue(null);

    const response = await getModelAnswer(
      new Request("http://localhost/api/writing/prompts/wr-missing/model-answer"),
      ctx("wr-missing"),
    );

    expect(response.status).toBe(404);
  });

  it("returns exactly the answer payload with a no-store header", async () => {
    hoisted.getPublishedWritingModelAnswer.mockResolvedValue({
      promptId: "wr-t1-sample-01",
      modelAnswerFr: "Bonjour, je t'invite à ma fête.",
    });

    const response = await getModelAnswer(
      new Request("http://localhost/api/writing/prompts/wr-t1-sample-01/model-answer"),
      ctx("wr-t1-sample-01"),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      promptId: "wr-t1-sample-01",
      modelAnswerFr: "Bonjour, je t'invite à ma fête.",
      learningExample: true,
    });
    // No content metadata, no database columns.
    expect(Object.keys(body).sort()).toEqual([
      "learningExample",
      "modelAnswerFr",
      "promptId",
    ]);
  });
});
