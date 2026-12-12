import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The route handlers import `server-only` modules (Supabase server client,
 * admin client). They are replaced wholesale so the tests exercise the real
 * handler logic — status/version validation, RPC argument mapping, result-code
 * translation — without touching a database.
 */
const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: hoisted.getAuthenticatedUser,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: hoisted.createAdminSupabaseClient,
}));

import { POST as bulkPublishRoute } from "@/app/api/admin/questions/bulk-publish/route";
import { POST as publishRoute } from "@/app/api/admin/questions/[questionId]/publish/route";
import { LISTENING_AUDIO_MISSING_REASON } from "@/lib/admin/publishing";

const ADMIN_EMAIL = "admin@example.com";
const QUESTION_ID = "q-read-01-01";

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

function publishRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return jsonRequest(`/api/admin/questions/${QUESTION_ID}/publish`, body, headers);
}

const params = { params: Promise.resolve({ questionId: QUESTION_ID }) };

function signInAs(email: string | null) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: email ? { id: "admin-user", email } : null,
    supabaseConfigured: true,
  });
}

function rpcReturns(result: unknown) {
  hoisted.rpc.mockResolvedValue({ data: result, error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_EMAILS = ADMIN_EMAIL;
  signInAs(ADMIN_EMAIL);
  hoisted.createAdminSupabaseClient.mockReturnValue({
    rpc: hoisted.rpc,
    from: hoisted.from,
  });
  // Default: the Listening pre-check finds no rows, so every item reaches the
  // RPC exactly as before. Individual tests can override this result.
  hoisted.from.mockImplementation(() => ({
    select: () => ({
      in: async () => ({ data: [], error: null }),
    }),
  }));
  rpcReturns({ status: "success", old_status: "draft", new_status: "published", version: 2 });
});

describe("POST /api/admin/questions/[questionId]/publish — access control", () => {
  it("returns 404 for a signed-out caller", async () => {
    signInAs(null);
    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("not_found");
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("returns 404 for a signed-in non-admin", async () => {
    signInAs("someone-else@example.com");
    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );
    expect(response.status).toBe(404);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }, { origin: "https://evil.test" }),
      params,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("cross_origin_request");
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/questions/[questionId]/publish — request validation", () => {
  it.each([["archived"], ["needs_review"], [""], [null], [undefined]])(
    "rejects unsupported status %s",
    async (status) => {
      const response = await publishRoute(publishRequest({ status, expectedVersion: 1 }), params);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("invalid_request");
      expect(hoisted.rpc).not.toHaveBeenCalled();
    },
  );

  it.each([["missing", {}], ["string", { expectedVersion: "2" }], ["fractional", { expectedVersion: 1.5 }], ["zero", { expectedVersion: 0 }]])(
    "rejects an expected version that is %s",
    async (_label, extra) => {
      const response = await publishRoute(
        publishRequest({ status: "published", ...(extra as object) }),
        params,
      );
      expect(response.status).toBe(400);
      expect(hoisted.rpc).not.toHaveBeenCalled();
    },
  );
});

describe("POST /api/admin/questions/[questionId]/publish — RPC result mapping", () => {
  it("publishes and reports the new version", async () => {
    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      questionId: QUESTION_ID,
      status: "published",
      previousStatus: "draft",
      version: 2,
      alreadyApplied: false,
    });
    expect(hoisted.rpc).toHaveBeenCalledWith("publish_question_with_audit", {
      p_question_id: QUESTION_ID,
      p_expected_version: 1,
      p_target_status: "published",
      p_admin_email: ADMIN_EMAIL,
    });
  });

  it("unpublishes with the same RPC and no client-side lock", async () => {
    rpcReturns({ status: "success", old_status: "published", new_status: "draft", version: 3 });

    const response = await publishRoute(
      publishRequest({ status: "draft", expectedVersion: 2 }),
      params,
    );

    expect(response.status).toBe(200);
    expect(hoisted.rpc).toHaveBeenCalledWith(
      "publish_question_with_audit",
      expect.objectContaining({ p_target_status: "draft", p_expected_version: 2 }),
    );
  });

  it("treats a repeated transition as success, not an error", async () => {
    rpcReturns({ status: "already_applied", old_status: "published", new_status: "published", version: 4 });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 4 }),
      params,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "published", alreadyApplied: true });
  });

  it("maps stale versions to 409 content_changed", async () => {
    rpcReturns({ status: "stale", reason: "Content changed" });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("content_changed");
  });

  it("surfaces the publication validation reason as a 422", async () => {
    rpcReturns({ status: "validation_failure", reason: "Listening audio is missing." });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.error.code).toBe("validation_failure");
    expect(body.error.message).toBe("Listening audio is missing.");
  });

  it("falls back to the shared listening reason when validation gives no reason", async () => {
    rpcReturns({ status: "validation_failure" });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toBe(LISTENING_AUDIO_MISSING_REASON);
  });

  it("maps a locked item to 409 content_locked", async () => {
    rpcReturns({ status: "locked", reason: "Published items cannot be edited." });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("content_locked");
  });

  it("maps unknown questions to 404", async () => {
    rpcReturns({ status: "not_found" });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("question_not_found");
  });

  it("never reports success for an unrecognised RPC status", async () => {
    rpcReturns({ status: "something_new" });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("storage_error");
  });

  it("returns 503 when the RPC itself fails", async () => {
    hoisted.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("storage_error");
  });

  it("returns 503 when the admin client is unavailable", async () => {
    hoisted.createAdminSupabaseClient.mockReturnValue(null);

    const response = await publishRoute(
      publishRequest({ status: "published", expectedVersion: 1 }),
      params,
    );

    expect(response.status).toBe(503);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/questions/bulk-publish", () => {
  it("returns 404 for a non-admin", async () => {
    signInAs("someone-else@example.com");
    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", {
        items: [{ id: QUESTION_ID, expectedVersion: 1 }],
      }),
    );
    expect(response.status).toBe(404);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("rejects an empty selection", async () => {
    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items: [] }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
  });

  it("rejects a missing items array", async () => {
    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { ids: ["q-1"] }),
    );
    expect(response.status).toBe(400);
  });

  it("refuses bulk unpublish", async () => {
    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", {
        status: "draft",
        items: [{ id: QUESTION_ID, expectedVersion: 1 }],
      }),
    );
    expect(response.status).toBe(400);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("refuses more than 20 items without calling the RPC", async () => {
    const items = Array.from({ length: 21 }, (_unused, index) => ({
      id: `q-${index}`,
      expectedVersion: 1,
    }));

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items }),
    );

    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("bulk_limit");
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("publishes exactly 20 items", async () => {
    const items = Array.from({ length: 20 }, (_unused, index) => ({
      id: `q-${index}`,
      expectedVersion: 1,
    }));

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items }),
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.counts).toEqual({ success: 20, validation: 0, other: 0 });
    expect(hoisted.rpc).toHaveBeenCalledTimes(20);
  });

  it("keeps the bulk pre-check reason identical to the RPC's reason", () => {
    expect(LISTENING_AUDIO_MISSING_REASON).toBe("Listening audio is missing.");
  });

  it("fails closed when the Listening pre-check errors", async () => {
    hoisted.from.mockImplementation(() => ({
      select: () => ({
        in: async () => ({ data: null, error: { message: "db down" } }),
      }),
    }));

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", {
        items: [
          { id: "q-1", expectedVersion: 1 },
          { id: "q-2", expectedVersion: 1 },
        ],
      }),
    );

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("storage_error");
    // A failed pre-check must not guess "nothing missing" and start publishing.
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("skips draft Listening questions without audio and reports them", async () => {
    hoisted.from.mockImplementation(() => ({
      select: () => ({
        in: async () => ({
          data: [
            { id: "q-listening", module: "listening", status: "draft", audio_object_key: null },
            { id: "q-reading", module: "reading", status: "draft", audio_object_key: null },
            { id: "q-ready", module: "listening", status: "draft", audio_object_key: "listening/a.mp3" },
          ],
          error: null,
        }),
      }),
    }));

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", {
        items: [
          { id: "q-listening", expectedVersion: 1 },
          { id: "q-reading", expectedVersion: 1 },
          { id: "q-ready", expectedVersion: 1 },
        ],
      }),
    );

    const body = await response.json();
    expect(body.validationFailures).toEqual([
      { id: "q-listening", reason: "Listening audio is missing." },
    ]);
    expect(body.successfullyPublished).toEqual(["q-reading", "q-ready"]);
    expect(hoisted.rpc).toHaveBeenCalledTimes(2);
  });

  it("buckets each item by its RPC outcome", async () => {
    hoisted.rpc.mockImplementation(async (_fn: string, args: { p_question_id: string }) => {
      switch (args.p_question_id) {
        case "q-success":
          return { data: { status: "success", version: 2 }, error: null };
        case "q-repeat":
          return { data: { status: "already_applied", version: 2 }, error: null };
        case "q-invalid":
          return {
            data: { status: "validation_failure", reason: "Listening audio is missing." },
            error: null,
          };
        case "q-stale":
          return { data: { status: "stale" }, error: null };
        case "q-missing":
          return { data: { status: "not_found" }, error: null };
        case "q-error":
          return { data: null, error: { message: "boom" } };
        default:
          return { data: { status: "unknown" }, error: null };
      }
    });

    const items = [
      "q-success",
      "q-repeat",
      "q-invalid",
      "q-stale",
      "q-missing",
      "q-error",
      "q-weird",
    ].map((id) => ({ id, expectedVersion: 1 }));

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.successfullyPublished).toEqual(["q-success", "q-repeat"]);
    expect(body.validationFailures).toEqual([
      { id: "q-invalid", reason: "Listening audio is missing." },
    ]);
    expect(body.otherFailures.map((failure: { id: string }) => failure.id)).toEqual([
      "q-stale",
      "q-missing",
      "q-error",
      "q-weird",
    ]);
    expect(body.counts).toEqual({ success: 2, validation: 1, other: 4 });
  });

  it("does not call the RPC twice for a duplicated id", async () => {
    const items = [
      { id: "q-1", expectedVersion: 1 },
      { id: "q-1", expectedVersion: 1 },
    ];

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items }),
    );
    const body = await response.json();

    expect(hoisted.rpc).toHaveBeenCalledTimes(1);
    expect(body.successfullyPublished).toEqual(["q-1"]);
    expect(body.otherFailures).toEqual([
      { id: "q-1", reason: "Duplicate item in request." },
    ]);
  });

  it("rejects an item without a usable expected version without calling the RPC", async () => {
    const items = [
      { id: "q-1", expectedVersion: 1 },
      { id: "q-2" },
      { expectedVersion: 3 },
    ];

    const response = await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", { items }),
    );
    const body = await response.json();

    expect(hoisted.rpc).toHaveBeenCalledTimes(1);
    expect(body.counts).toEqual({ success: 1, validation: 0, other: 2 });
  });

  it("sends the publishing admin's email to every audit row", async () => {
    await bulkPublishRoute(
      jsonRequest("/api/admin/questions/bulk-publish", {
        items: [
          { id: "q-1", expectedVersion: 1 },
          { id: "q-2", expectedVersion: 1 },
        ],
      }),
    );

    for (const call of hoisted.rpc.mock.calls) {
      expect(call[1]).toMatchObject({
        p_target_status: "published",
        p_admin_email: ADMIN_EMAIL,
      });
    }
  });
});
