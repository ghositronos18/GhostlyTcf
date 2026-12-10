import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  getAuthenticatedUser: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  rpc: vi.fn(),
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

import { POST as createRoute } from "@/app/api/admin/questions/route";
import { PATCH as editRoute } from "@/app/api/admin/questions/[questionId]/route";
import { POST as importRoute } from "@/app/api/admin/questions/import/route";

const ADMIN_EMAIL = "admin@example.com";
const QUESTION_ID = "q-read-01-01";

function jsonRequest(path: string, body: unknown, method = "POST", headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const readParams = { params: Promise.resolve({ questionId: QUESTION_ID }) };

function signInAs(email: string | null) {
  hoisted.getAuthenticatedUser.mockResolvedValue({
    user: email ? { id: "admin-user", email } : null,
    supabaseConfigured: true,
  });
}

function rpcReturns(result: unknown) {
  hoisted.rpc.mockResolvedValue({ data: result, error: null });
}

function firstRpcCall(): [string, Record<string, any>] {
  const call = hoisted.rpc.mock.calls[0];
  if (!call) throw new Error("RPC was not called");
  return call as [string, Record<string, any>];
}

const validNewQuestion = {
  id: QUESTION_ID,
  test_id: "test-01",
  content_version: "2026.12.07-starter",
  module: "reading",
  question_number: 1,
  cefr_level: "B1",
  prompt_text: "Choisissez la bonne réponse.",
  options_json: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
  correct_option_id: "a",
  explanation_en: "A matches the passage.",
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_EMAILS = ADMIN_EMAIL;
  signInAs(ADMIN_EMAIL);
  hoisted.createAdminSupabaseClient.mockReturnValue({ rpc: hoisted.rpc });
  rpcReturns({ status: "success", version: 1 });
});

describe("POST /api/admin/questions — create", () => {
  it("returns 404 for a non-admin", async () => {
    signInAs("outsider@example.com");
    const response = await createRoute(jsonRequest("/api/admin/questions", validNewQuestion));
    expect(response.status).toBe(404);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const response = await createRoute(
      jsonRequest("/api/admin/questions", validNewQuestion, "POST", { origin: "https://evil.example" }),
    );
    expect(response.status).toBe(403);
  });

  it("rejects a payload without the required fields", async () => {
    const { correct_option_id: _omit, ...incomplete } = validNewQuestion;
    const response = await createRoute(jsonRequest("/api/admin/questions", incomplete));
    expect(response.status).toBe(400);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("forces Draft and passes the title and audit email to the RPC", async () => {
    const response = await createRoute(
      jsonRequest("/api/admin/questions", { ...validNewQuestion, title: "  Marché aux puces  ", status: "published" }),
    );
    expect(response.status).toBe(201);
    const [name, args] = firstRpcCall();
    expect(name).toBe("admin_create_question");
    expect(args.p_admin_email).toBe(ADMIN_EMAIL);
    expect(args.p_record.status).toBe("draft");
    expect(args.p_record.title).toBe("Marché aux puces");
    expect(args.p_record.question_number).toBe("1");
    expect(await response.json()).toEqual({ id: QUESTION_ID, status: "draft", version: 1 });
  });

  it("maps a question-number clash to 409 without leaking the database error", async () => {
    rpcReturns({ status: "conflict", reason: "Question number is already used in this test." });
    const response = await createRoute(jsonRequest("/api/admin/questions", validNewQuestion));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("question_number_conflict");
  });

  it("maps an unexpected storage status to 503 instead of fake success", async () => {
    rpcReturns({ status: "storage_error", reason: "Question could not be stored." });
    const response = await createRoute(jsonRequest("/api/admin/questions", validNewQuestion));
    expect(response.status).toBe(503);
  });
});

describe("PATCH /api/admin/questions/[questionId] — edit", () => {
  it("allows a title-only edit through the allowlist", async () => {
    rpcReturns({ status: "success", version: 2 });
    const response = await editRoute(
      jsonRequest(`/api/admin/questions/${QUESTION_ID}`, { expectedVersion: 1, title: "Nouveau titre" }, "PATCH"),
      readParams,
    );
    expect(response.status).toBe(200);
    const [, args] = firstRpcCall();
    expect(args.p_patch).toEqual({ title: "Nouveau titre" });
    expect(args.p_expected_version).toBe(1);
  });

  it("still drops fields outside the allowlist", async () => {
    rpcReturns({ status: "success", version: 2 });
    await editRoute(
      jsonRequest(`/api/admin/questions/${QUESTION_ID}`, { expectedVersion: 1, status: "published", id: "hacked" }, "PATCH"),
      readParams,
    );
    const [, args] = firstRpcCall();
    expect(args.p_patch).toEqual({});
  });

  it("maps revision_required to 409 so the UI can explain the lock", async () => {
    rpcReturns({ status: "revision_required", reason: "This Published item has 3 past attempt(s)." });
    const response = await editRoute(
      jsonRequest(`/api/admin/questions/${QUESTION_ID}`, { expectedVersion: 1, title: "x" }, "PATCH"),
      readParams,
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("revision_required");
  });

  it("maps storage_error to 503 instead of fake success", async () => {
    rpcReturns({ status: "storage_error", reason: "Question could not be updated." });
    const response = await editRoute(
      jsonRequest(`/api/admin/questions/${QUESTION_ID}`, { expectedVersion: 1, title: "x" }, "PATCH"),
      readParams,
    );
    expect(response.status).toBe(503);
  });
});

describe("POST /api/admin/questions/import", () => {
  const importItem = {
    id: "q-import-01",
    test_id: "test-01",
    content_version: "2026.12.07-starter",
    module: "listening",
    question_number: 9,
    cefr_level: "A2",
    prompt_text: "Écoutez l'audio.",
    options_json: [{ id: "a", text: "A" }, { id: "b", text: "B" }],
    correct_option_id: "a",
    explanation_en: "The speaker confirms A.",
    audio_object_key: "audio/q-import-01.mp3",
    title: "À la gare",
  };

  it("previews without writing and rejects writing/speaking rows", async () => {
    const response = await importRoute(
      jsonRequest("/api/admin/questions/import", {
        items: [importItem, { ...importItem, id: "q-writing-01", module: "writing" }],
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.preview).toBe(true);
    expect(body.valid).toEqual(["q-import-01"]);
    expect(body.invalid).toEqual([
      { id: "q-writing-01", reason: "Import supports Listening and Reading only." },
    ]);
    expect(hoisted.rpc).not.toHaveBeenCalled();
  });

  it("saves confirmed rows as Draft and forwards the title", async () => {
    const response = await importRoute(
      jsonRequest("/api/admin/questions/import", { items: [importItem], confirmImport: true }),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.saved).toEqual(["q-import-01"]);
    const [, args] = firstRpcCall();
    expect(args.p_record.status).toBe("draft");
    expect(args.p_record.title).toBe("À la gare");
  });
});
