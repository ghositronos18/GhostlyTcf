import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  cookies: vi.fn(),
  createSignedUrl: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: hoisted.cookies,
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: hoisted.getAuthenticatedUser,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: hoisted.createAdminSupabaseClient,
}));

import { POST as audioUrlRoute } from "@/app/api/listening/audio-url/route";
import { GUEST_COOKIE_NAME, signGuestCookieToken } from "@/lib/guest/cookie";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const GUEST_ATTEMPT_ID = "22222222-2222-4222-8222-222222222222";
const AUDIO_KEY = "listening/q-list-01-01-2026.12.07-starter.mp3";
const SIGNED_URL =
  "https://project.supabase.co/storage/v1/object/sign/listening-audio/q01.mp3?token=abc";

const TEST_ID = "test-listening-1";
const CONTENT_VERSION = "2026.12.07-starter";

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

const empty: QueryResult = { data: null, error: null };
let attemptsResult: QueryResult = empty;
let questionsResult: QueryResult = empty;
let guestStatusResult: QueryResult = empty;
const filtersByTable: Record<string, Array<[string, unknown]>> = {};

/**
 * Minimal PostgREST builder: every filter records itself and returns the
 * builder, `maybeSingle()` resolves, and awaiting the builder resolves too.
 */
function builder(table: string, read: () => QueryResult) {
  const chain: Record<string, unknown> = {};
  const filters: Array<[string, unknown]> = [];
  filtersByTable[table] = filters;

  chain.select = () => chain;
  for (const method of ["in", "order", "limit"]) {
    chain[method] = () => chain;
  }
  chain.eq = (column: string, value: unknown) => {
    filters.push([column, value]);
    return chain;
  };
  chain.maybeSingle = async () => read();
  chain.then = (resolve: (value: QueryResult) => unknown) => resolve(read());
  return chain;
}

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/listening/audio-url", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function signInAs(email: string | null) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: email ? { id: "user-1", email } : null,
    supabaseConfigured: true,
  });
}

function signedInAttempt(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: ATTEMPT_ID,
      test_id: TEST_ID,
      content_version: CONTENT_VERSION,
      status: "in_progress",
      ...overrides,
    },
    error: null,
  };
}

function guestStatus(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      status: "active",
      session_id: GUEST_ATTEMPT_ID,
      guest_attempt: {
        id: GUEST_ATTEMPT_ID,
        testId: TEST_ID,
        contentVersion: CONTENT_VERSION,
        module: "listening",
        status: "in_progress",
        answers: {},
      },
      ...overrides,
    },
    error: null,
  };
}

function withGuestCookie(token = "guest-token") {
  process.env.GUEST_TOKEN_SECRET = "test-secret-that-is-at-least-32-chars-long";
  hoisted.cookies.mockResolvedValue({
    get: (name: string) =>
      name === GUEST_COOKIE_NAME
        ? { value: signGuestCookieToken(token) ?? "" }
        : undefined,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(filtersByTable)) delete filtersByTable[key];
  attemptsResult = empty;
  questionsResult = empty;
  guestStatusResult = empty;
  signInAs("student@example.com");
  hoisted.cookies.mockResolvedValue({ get: () => undefined });

  hoisted.from.mockImplementation((table: string) => {
    if (table === "test_attempts") return builder(table, () => attemptsResult);
    if (table === "questions") return builder(table, () => questionsResult);
    return builder(table, () => empty);
  });

  hoisted.rpc.mockImplementation(async () => guestStatusResult);

  hoisted.createSignedUrl.mockResolvedValue({
    data: { signedUrl: SIGNED_URL },
    error: null,
  });

  hoisted.createAdminSupabaseClient.mockReturnValue({
    from: hoisted.from,
    rpc: hoisted.rpc,
    storage: {
      from: () => ({ createSignedUrl: hoisted.createSignedUrl }),
    },
  });
});

describe("POST /api/listening/audio-url", () => {
  it("rejects a signed-out caller with no guest cookie", async () => {
    signInAs(null);

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const response = await audioUrlRoute(
      request(
        { attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY },
        { origin: "https://evil.test" },
      ),
    );

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("cross_origin_request");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("rejects a missing or blank audio key", async () => {
    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: "   " }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("rejects a missing or malformed attempt id", async () => {
    const response = await audioUrlRoute(request({ audioObjectKey: AUDIO_KEY }));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("signs audio for an attempt owned by the signed-in caller", async () => {
    attemptsResult = signedInAttempt();
    questionsResult = { data: { id: "q-1" }, error: null };

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ url: SIGNED_URL });
    expect(hoisted.createSignedUrl).toHaveBeenCalledWith(AUDIO_KEY, 900);
    expect(response.headers.get("cache-control")).toBe("no-store");

    // Ownership is enforced in the query, not just after the read.
    const attemptFilters = filtersByTable["test_attempts"] ?? [];
    expect(attemptFilters).toContainEqual(["id", ATTEMPT_ID]);
    expect(attemptFilters).toContainEqual(["user_id", "user-1"]);
  });

  it("allows review playback on a completed attempt", async () => {
    attemptsResult = signedInAttempt({ status: "completed" });
    questionsResult = { data: { id: "q-1" }, error: null };

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: SIGNED_URL });
    expect(hoisted.createSignedUrl).toHaveBeenCalledWith(AUDIO_KEY, 900);
  });

  it("returns the same 404 for an attempt the caller does not own", async () => {
    attemptsResult = empty;

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("audio_not_found");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("will not sign a key outside the attempt's test and version", async () => {
    attemptsResult = signedInAttempt();
    questionsResult = empty;

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("audio_not_found");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();

    const questionFilters = filtersByTable["questions"] ?? [];
    expect(questionFilters).toContainEqual(["test_id", TEST_ID]);
    expect(questionFilters).toContainEqual(["content_version", CONTENT_VERSION]);
    expect(questionFilters).toContainEqual(["module", "listening"]);
    expect(questionFilters).toContainEqual(["audio_object_key", AUDIO_KEY]);
  });

  it("accepts a valid signed guest cookie and matching guest attempt", async () => {
    process.env.GUEST_TOKEN_SECRET = "test-secret-that-is-at-least-32-chars-long";
    signInAs(null);
    withGuestCookie();
    guestStatusResult = guestStatus();
    questionsResult = { data: { id: "q-1" }, error: null };

    const response = await audioUrlRoute(
      request({ attemptId: GUEST_ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: SIGNED_URL });
    expect(hoisted.rpc).toHaveBeenCalledWith("guest_session_status", {
      p_token_hash: expect.any(String),
    });
  });

  it("rejects a guest attempt id that does not match the cookie's session", async () => {
    signInAs(null);
    withGuestCookie();
    guestStatusResult = guestStatus();

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("audio_not_found");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("rejects an invalid guest cookie", async () => {
    signInAs(null);
    hoisted.cookies.mockResolvedValue({
      get: () => ({ value: "not-a-signed-cookie" }),
    });

    const response = await audioUrlRoute(
      request({ attemptId: GUEST_ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(401);
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns 404 when the guest session is not active", async () => {
    signInAs(null);
    withGuestCookie();
    guestStatusResult = { data: { status: "expired" }, error: null };

    const response = await audioUrlRoute(
      request({ attemptId: GUEST_ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(404);
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("fails closed when the attempt lookup errors", async () => {
    attemptsResult = { data: null, error: { message: "db down" } };

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("storage_error");
    expect(JSON.stringify(body)).not.toContain("db down");
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("fails closed when the guest lookup errors", async () => {
    signInAs(null);
    withGuestCookie();
    guestStatusResult = { data: null, error: { message: "db down" } };

    const response = await audioUrlRoute(
      request({ attemptId: GUEST_ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(503);
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("fails closed when the question lookup errors", async () => {
    attemptsResult = signedInAttempt();
    questionsResult = { data: null, error: { message: "db down" } };

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );

    expect(response.status).toBe(503);
    expect(hoisted.createSignedUrl).not.toHaveBeenCalled();
  });

  it("reports a safe error when signing fails", async () => {
    attemptsResult = signedInAttempt();
    questionsResult = { data: { id: "q-1" }, error: null };
    hoisted.createSignedUrl.mockResolvedValue({
      data: null,
      error: { message: "object not found" },
    });

    const response = await audioUrlRoute(
      request({ attemptId: ATTEMPT_ID, audioObjectKey: AUDIO_KEY }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("storage_error");
    expect(JSON.stringify(body)).not.toContain("object not found");
  });
});
