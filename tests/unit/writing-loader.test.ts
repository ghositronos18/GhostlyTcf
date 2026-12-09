import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const hoisted = vi.hoisted(() => ({
  shouldUseLocalDataFallback: vi.fn(),
  getPublishedVersionKeys: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  shouldUseLocalDataFallback: hoisted.shouldUseLocalDataFallback,
}));

vi.mock("@/lib/content/published", () => ({
  getPublishedVersionKeys: hoisted.getPublishedVersionKeys,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: hoisted.createAdminSupabaseClient,
}));

import {
  getPublishedWritingModelAnswer,
  getPublishedWritingPromptById,
  getPublishedWritingPrompts,
} from "@/lib/content/writing";

const SECRET_ANSWER = "Modèle : ceci est une réponse secrète.";

const ROW = {
  id: "wr-t1-sample-01",
  tache: 1,
  category: "Message personnel",
  title_fr: "Invitation à un ami",
  instructions_fr: "Écrivez un message pour inviter un ami.",
  instructions_en: "Write a message inviting a friend.",
  min_words: 60,
  max_words: 120,
  guidance_en: "Use a friendly tone.",
  useful_phrases_json: ["Bonjour"],
  vocabulary_json: [{ term: "ami", meaning: "friend" }],
  is_guest_preview: true,
  // Deliberately present on the fake row to prove the projection strips it.
  model_answer_fr: SECRET_ANSWER,
};

interface AdminConfig {
  listRows?: Record<string, unknown>[];
  singleRow?: Record<string, unknown> | null;
}

/**
 * Chainable, thenable fake of the Supabase query builder. Records every
 * `select()` column list so tests can assert the hidden column is excluded.
 */
function createAdminMock(config: AdminConfig) {
  const selectColumns: string[] = [];

  const builder: Record<string, unknown> = {};
  builder.select = (columns: string) => {
    selectColumns.push(columns);
    return builder;
  };
  builder.eq = () => builder;
  builder.in = () => builder;
  builder.order = () => builder;
  builder.maybeSingle = async () => ({
    data: config.singleRow ?? null,
    error: null,
  });
  // Makes `await builder` resolve the list query.
  builder.then = (
    onFulfilled: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) =>
    Promise.resolve({ data: config.listRows ?? [], error: null }).then(
      onFulfilled,
      onRejected,
    );

  return {
    client: { from: () => builder },
    selectColumns,
  };
}

function useSupabase(config: AdminConfig) {
  const mock = createAdminMock(config);
  hoisted.shouldUseLocalDataFallback.mockReturnValue(false);
  hoisted.createAdminSupabaseClient.mockReturnValue(mock.client);
  hoisted.getPublishedVersionKeys.mockResolvedValue(["2026.12.07-starter"]);
  return mock;
}

beforeEach(() => {
  hoisted.shouldUseLocalDataFallback.mockReset();
  hoisted.createAdminSupabaseClient.mockReset();
  hoisted.getPublishedVersionKeys.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getPublishedWritingPrompts", () => {
  it("falls back to /data/writing.json and never emits the model answer", async () => {
    hoisted.shouldUseLocalDataFallback.mockReturnValue(true);

    const listing = await getPublishedWritingPrompts();

    expect(listing.dataSource).toBe("local_json_fallback");
    expect(listing.prompts).toHaveLength(3);
    expect(listing.prompts.every((p) => p.usefulPhrases.length >= 0)).toBe(true);

    const serialized = JSON.stringify(listing);
    expect(serialized).not.toContain("modelAnswerFr");
  });

  it("maps published rows onto the public DTO and strips hidden fields", async () => {
    const { selectColumns } = useSupabase({ listRows: [ROW] });

    const listing = await getPublishedWritingPrompts();

    expect(listing.dataSource).toBe("supabase");
    expect(listing.prompts).toHaveLength(1);
    expect(listing.prompts[0]).toMatchObject({
      id: ROW.id,
      tache: 1,
      titleFr: ROW.title_fr,
      maxWords: 120,
      isGuestPreview: true,
    });

    // The projection drops the hidden column even though the row carried it.
    expect(listing.prompts[0]).not.toHaveProperty("modelAnswerFr");
    expect(JSON.stringify(listing)).not.toContain(SECRET_ANSWER);

    // The column list must never request the answer.
    expect(selectColumns).not.toHaveLength(0);
    expect(selectColumns.every((cols) => !cols.includes("model_answer_fr"))).toBe(
      true,
    );
  });

  it("falls back when the version lookup fails", async () => {
    hoisted.shouldUseLocalDataFallback.mockReturnValue(false);
    hoisted.createAdminSupabaseClient.mockReturnValue({});
    hoisted.getPublishedVersionKeys.mockResolvedValue(null);

    const listing = await getPublishedWritingPrompts();

    expect(listing.dataSource).toBe("local_json_fallback");
  });
});

describe("getPublishedWritingPromptById", () => {
  it("returns null for an unpublished id", async () => {
    useSupabase({ singleRow: null });

    const detail = await getPublishedWritingPromptById("wr-missing");

    expect(detail.prompt).toBeNull();
  });

  it("returns the public prompt without the model answer", async () => {
    const { selectColumns } = useSupabase({ singleRow: ROW });

    const detail = await getPublishedWritingPromptById(ROW.id);

    expect(detail.prompt?.id).toBe(ROW.id);
    expect(detail.prompt).not.toHaveProperty("modelAnswerFr");
    expect(JSON.stringify(detail)).not.toContain(SECRET_ANSWER);
    expect(selectColumns.every((cols) => !cols.includes("model_answer_fr"))).toBe(
      true,
    );
  });
});

describe("getPublishedWritingModelAnswer", () => {
  it("selects and returns the hidden answer for a published prompt", async () => {
    const { selectColumns } = useSupabase({
      singleRow: { id: ROW.id, model_answer_fr: SECRET_ANSWER },
    });

    const answer = await getPublishedWritingModelAnswer(ROW.id);

    expect(answer).toEqual({
      promptId: ROW.id,
      modelAnswerFr: SECRET_ANSWER,
    });
    // This is the one read allowed to request the answer column.
    expect(selectColumns.some((cols) => cols.includes("model_answer_fr"))).toBe(
      true,
    );
  });

  it("returns null when the prompt is not published", async () => {
    useSupabase({ singleRow: null });

    expect(await getPublishedWritingModelAnswer("wr-missing")).toBeNull();
  });

  it("serves the local answer when Supabase is unconfigured", async () => {
    hoisted.shouldUseLocalDataFallback.mockReturnValue(true);

    const answer = await getPublishedWritingModelAnswer("wr-t1-sample-01");

    expect(answer?.promptId).toBe("wr-t1-sample-01");
    expect(answer?.modelAnswerFr.length).toBeGreaterThan(0);
  });
});
