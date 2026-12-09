import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { shouldUseLocalDataFallback } from "@/lib/env";
import { WritingCatalogFileSchema } from "@/lib/content/authoring";
import {
  PublicWritingPromptSchema,
  toPublicWritingPrompt,
  type PublicWritingPrompt,
} from "@/lib/content/public";
import { getPublishedVersionKeys } from "@/lib/content/published";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * Published-only Writing reads.
 *
 * `writing_prompts` has RLS enabled with no anon/authenticated SELECT policy
 * (migration 002), so the browser can never query it directly. Every read here
 * goes through the service-role client and a published-version filter, exactly
 * like Listening/Reading.
 *
 * The model answer is the only hidden writing field. The list/detail column
 * lists deliberately exclude `model_answer_fr`; only
 * `getPublishedWritingModelAnswer()` selects it, and only the reveal endpoint
 * calls that function.
 */

export type ContentDataSource = "supabase" | "local_json_fallback";

export interface WritingListing {
  dataSource: ContentDataSource;
  contentVersion: string;
  prompts: PublicWritingPrompt[];
}

export interface WritingPromptDetail {
  dataSource: ContentDataSource;
  contentVersion: string;
  prompt: PublicWritingPrompt | null;
}

export interface WritingModelAnswer {
  promptId: string;
  modelAnswerFr: string;
}

/**
 * Public-safe columns. `model_answer_fr` must never appear here.
 * Keep this in sync with `PublicWritingPromptSchema`.
 */
const PUBLIC_WRITING_COLUMNS = [
  "id",
  "tache",
  "category",
  "title_fr",
  "instructions_fr",
  "instructions_en",
  "min_words",
  "max_words",
  "guidance_en",
  "useful_phrases_json",
  "vocabulary_json",
  "is_guest_preview",
].join(", ");

interface WritingPromptRow {
  id: string;
  tache: number;
  category: string;
  title_fr: string;
  instructions_fr: string;
  instructions_en: string | null;
  min_words: number;
  max_words: number;
  guidance_en: string;
  useful_phrases_json: string[] | null;
  vocabulary_json: { term: string; meaning: string }[] | null;
  is_guest_preview: boolean;
}

/**
 * Projects a database row onto the public DTO. The Zod parse is a second
 * guardrail: it strips any unexpected key, so a future column cannot leak just
 * because someone widened the select list.
 */
function toPublicPromptFromRow(row: WritingPromptRow): PublicWritingPrompt {
  return PublicWritingPromptSchema.parse({
    id: row.id,
    tache: row.tache,
    category: row.category,
    titleFr: row.title_fr,
    instructionsFr: row.instructions_fr,
    instructionsEn: row.instructions_en,
    minWords: row.min_words,
    maxWords: row.max_words,
    guidanceEn: row.guidance_en,
    usefulPhrases: row.useful_phrases_json ?? [],
    vocabulary: row.vocabulary_json ?? [],
    isGuestPreview: row.is_guest_preview,
  });
}

async function readLocalWritingCatalog() {
  const filePath = path.join(process.cwd(), "data", "writing.json");
  const raw = await readFile(filePath, "utf-8");
  return WritingCatalogFileSchema.parse(JSON.parse(raw) as unknown);
}

function sortPrompts(prompts: PublicWritingPrompt[]): PublicWritingPrompt[] {
  return [...prompts].sort((a, b) =>
    a.tache === b.tache ? a.id.localeCompare(b.id) : a.tache - b.tache,
  );
}

async function localListing(): Promise<WritingListing> {
  const catalog = await readLocalWritingCatalog();
  return {
    dataSource: "local_json_fallback",
    contentVersion: catalog.version,
    prompts: sortPrompts(catalog.prompts.map(toPublicWritingPrompt)),
  };
}

async function localDetail(id: string): Promise<WritingPromptDetail> {
  const listing = await localListing();
  return {
    dataSource: listing.dataSource,
    contentVersion: listing.contentVersion,
    prompt: listing.prompts.find((prompt) => prompt.id === id) ?? null,
  };
}

async function localModelAnswer(id: string): Promise<WritingModelAnswer | null> {
  const catalog = await readLocalWritingCatalog();
  const prompt = catalog.prompts.find((entry) => entry.id === id);
  return prompt ? { promptId: prompt.id, modelAnswerFr: prompt.modelAnswerFr } : null;
}

/**
 * All published writing prompts, newest published versions only.
 * Falls back to `/data/writing.json` when Supabase is unconfigured, the version
 * lookup fails, or the query errors. An empty published table is a real empty
 * state (the page shows its "no prompts yet" message), not a fallback trigger.
 */
export async function getPublishedWritingPrompts(): Promise<WritingListing> {
  if (shouldUseLocalDataFallback()) return localListing();

  const admin = createAdminSupabaseClient();
  if (!admin) return localListing();

  const versions = await getPublishedVersionKeys(admin);
  if (!versions || versions.length === 0) return localListing();

  const { data, error } = await admin
    .from("writing_prompts")
    .select(PUBLIC_WRITING_COLUMNS)
    .in("content_version", versions)
    .order("tache", { ascending: true })
    .order("id", { ascending: true });

  if (error) return localListing();

  return {
    dataSource: "supabase",
    contentVersion: "supabase-live",
    prompts: sortPrompts(
      ((data ?? []) as unknown as WritingPromptRow[]).map(toPublicPromptFromRow),
    ),
  };
}

/**
 * One published prompt. Missing ids and draft-only ids both return `null` so the
 * detail route can call `notFound()`.
 */
export async function getPublishedWritingPromptById(
  id: string,
): Promise<WritingPromptDetail> {
  if (shouldUseLocalDataFallback()) return localDetail(id);

  const admin = createAdminSupabaseClient();
  if (!admin) return localDetail(id);

  const versions = await getPublishedVersionKeys(admin);
  if (!versions || versions.length === 0) return localDetail(id);

  const { data, error } = await admin
    .from("writing_prompts")
    .select(PUBLIC_WRITING_COLUMNS)
    .eq("id", id)
    .in("content_version", versions)
    .maybeSingle();

  if (error) return localDetail(id);

  return {
    dataSource: "supabase",
    contentVersion: "supabase-live",
    prompt: data ? toPublicPromptFromRow(data as unknown as WritingPromptRow) : null,
  };
}

/**
 * The hidden answer. Only the authenticated reveal endpoint calls this; the
 * list and detail reads above never select `model_answer_fr`.
 */
export async function getPublishedWritingModelAnswer(
  id: string,
): Promise<WritingModelAnswer | null> {
  if (shouldUseLocalDataFallback()) return localModelAnswer(id);

  const admin = createAdminSupabaseClient();
  if (!admin) return localModelAnswer(id);

  const versions = await getPublishedVersionKeys(admin);
  if (!versions || versions.length === 0) return localModelAnswer(id);

  const { data, error } = await admin
    .from("writing_prompts")
    .select("id, model_answer_fr")
    .eq("id", id)
    .in("content_version", versions)
    .maybeSingle();

  if (error) return localModelAnswer(id);
  if (!data) return null;

  return {
    promptId: data.id as string,
    modelAnswerFr: data.model_answer_fr as string,
  };
}
