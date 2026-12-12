import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));

import { createSupabaseAttemptStore } from "@/lib/attempts/supabase-store";

/**
 * `findPublishedTest` gates playback on two things:
 *  - the requested content version must appear in `content_versions` as
 *    published (pinned and fallback lookups alike);
 *  - only questions whose own status is `published` are returned.
 *
 * The real adapter needs a live PostgREST endpoint, so these tests drive it
 * with a minimal in-memory client that implements just the chain used by
 * `findPublishedTest`.
 */

type Row = Record<string, unknown>;

interface FakeTables {
  content_versions: Row[];
  tests: Row[];
  questions: Row[];
}

const TEST_ID = "tcf-reading-sample-01";
const PUBLISHED_VERSION = "2026.12.07-starter";
const DRAFT_VERSION = "2026.12.08-draft";

interface FakeResult {
  data: unknown;
  error: null;
}

class FakeQuery {
  private readonly filters: Array<{ column: string; value: unknown }> = [];

  constructor(
    private readonly tables: FakeTables,
    private readonly table: keyof FakeTables,
  ) {}

  select() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ column, value: values });
    return this;
  }

  order() {
    return this;
  }

  limit() {
    return this;
  }

  maybeSingle() {
    return Promise.resolve(this.result(true));
  }

  then<TResult>(onfulfilled: (value: FakeResult) => TResult) {
    return Promise.resolve(this.result(false)).then(onfulfilled);
  }

  private result(single: boolean): FakeResult {
    const rows = (this.tables[this.table] ?? []).filter((row) =>
      this.filters.every(({ column, value }) =>
        Array.isArray(value)
          ? value.includes(row[column])
          : row[column] === value,
      ),
    );
    return { data: single ? (rows[0] ?? null) : rows, error: null };
  }
}

function fakeClient(tables: FakeTables): SupabaseClient {
  return {
    from: (table: string) => new FakeQuery(tables, table as keyof FakeTables),
  } as unknown as SupabaseClient;
}

function questionRow(overrides: Row): Row {
  return {
    id: "q-published-1",
    test_id: TEST_ID,
    content_version: PUBLISHED_VERSION,
    status: "published",
    question_number: 1,
    cefr_level: "B1",
    prompt_text: "Prompt",
    options_json: [
      { id: "A", text: "A" },
      { id: "B", text: "B" },
    ],
    passage_text: null,
    audio_object_key: null,
    correct_option_id: "A",
    transcript_fr: null,
    translation_en: null,
    key_sentence: null,
    explanation_en: "Because.",
    distractor_explanations: null,
    vocabulary_json: null,
    ...overrides,
  };
}

function buildTables(): FakeTables {
  return {
    content_versions: [
      {
        version: PUBLISHED_VERSION,
        status: "published",
        published_at: "2026-12-07T00:00:00.000Z",
      },
      { version: DRAFT_VERSION, status: "draft", published_at: null },
    ],
    tests: [
      {
        id: TEST_ID,
        content_version: PUBLISHED_VERSION,
        module: "reading",
        title: "Reading sample",
        test_number: 1,
        is_guest_eligible: true,
      },
      {
        id: TEST_ID,
        content_version: DRAFT_VERSION,
        module: "reading",
        title: "Reading sample",
        test_number: 1,
        is_guest_eligible: true,
      },
    ],
    questions: [
      questionRow({ id: "q-published-1", question_number: 1 }),
      questionRow({
        id: "q-draft-1",
        status: "draft",
        question_number: 2,
      }),
      questionRow({
        id: "q-published-in-draft-version",
        content_version: DRAFT_VERSION,
        question_number: 1,
      }),
    ],
  };
}

describe("createSupabaseAttemptStore().findPublishedTest", () => {
  it("returns null for an unknown content version", async () => {
    const store = createSupabaseAttemptStore(fakeClient(buildTables()));

    await expect(
      store.findPublishedTest(TEST_ID, "not-a-version"),
    ).resolves.toBeNull();
  });

  it("returns null when the pinned version is still a draft", async () => {
    const store = createSupabaseAttemptStore(fakeClient(buildTables()));

    await expect(
      store.findPublishedTest(TEST_ID, DRAFT_VERSION),
    ).resolves.toBeNull();
  });

  it("returns null when no content version is published", async () => {
    const store = createSupabaseAttemptStore(
      fakeClient({ ...buildTables(), content_versions: [] }),
    );

    await expect(store.findPublishedTest(TEST_ID)).resolves.toBeNull();
  });

  it("pins the pinned path to the requested version", async () => {
    const store = createSupabaseAttemptStore(fakeClient(buildTables()));

    const test = await store.findPublishedTest(TEST_ID, PUBLISHED_VERSION);

    expect(test?.contentVersion).toBe(PUBLISHED_VERSION);
  });

  it("only returns published questions on the pinned path", async () => {
    const store = createSupabaseAttemptStore(fakeClient(buildTables()));

    const test = await store.findPublishedTest(TEST_ID, PUBLISHED_VERSION);

    expect(test?.questions.map((question) => question.id)).toEqual([
      "q-published-1",
    ]);
  });

  it("only returns published questions on the fallback path", async () => {
    const store = createSupabaseAttemptStore(fakeClient(buildTables()));

    const test = await store.findPublishedTest(TEST_ID);

    expect(test?.contentVersion).toBe(PUBLISHED_VERSION);
    expect(test?.questions.map((question) => question.id)).toEqual([
      "q-published-1",
    ]);
  });
});
