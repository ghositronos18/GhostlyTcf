import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { SpeakingCatalogFileSchema } from "@/lib/content/authoring";
import {
  PublicSpeakingPromptSchema,
  toPublicSpeakingPrompt,
  type PublicSpeakingPrompt,
} from "@/lib/content/public";
import { getPublishedVersionKeys } from "@/lib/content/published";
import { shouldUseLocalDataFallback } from "@/lib/env";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface SpeakingListing {
  dataSource: "supabase" | "local_json_fallback";
  contentVersion: string;
  prompts: PublicSpeakingPrompt[];
}

interface SpeakingPromptRow {
  id: string;
  tache: number;
  category: string;
  title_fr: string;
  instructions_fr: string;
  instructions_en: string | null;
  prep_seconds: number;
  speak_seconds: number;
  rubric_notes: string;
}

async function readLocalSpeakingListing(): Promise<SpeakingListing> {
  const filePath = path.join(process.cwd(), "data", "speaking.json");
  const raw = await readFile(filePath, "utf-8");
  const parsed = SpeakingCatalogFileSchema.parse(JSON.parse(raw) as unknown);
  return {
    dataSource: "local_json_fallback",
    contentVersion: parsed.version,
    prompts: parsed.prompts.map(toPublicSpeakingPrompt),
  };
}

export async function getPublishedSpeakingPrompts(): Promise<SpeakingListing> {
  if (shouldUseLocalDataFallback()) {
    return readLocalSpeakingListing();
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return readLocalSpeakingListing();
  }

  const publishedVersions = await getPublishedVersionKeys(admin);
  if (!publishedVersions || publishedVersions.length === 0) {
    return readLocalSpeakingListing();
  }

  const { data, error } = await admin
    .from("speaking_prompts")
    .select(
      "id, tache, category, title_fr, instructions_fr, instructions_en, prep_seconds, speak_seconds, rubric_notes",
    )
    .in("content_version", publishedVersions)
    .order("tache", { ascending: true })
    .order("id", { ascending: true });

  if (error || !data || data.length === 0) {
    return readLocalSpeakingListing();
  }

  const prompts: PublicSpeakingPrompt[] = [];
  for (const row of data as SpeakingPromptRow[]) {
    const parsed = PublicSpeakingPromptSchema.safeParse({
      id: row.id,
      tache: row.tache,
      category: row.category,
      titleFr: row.title_fr,
      instructionsFr: row.instructions_fr,
      instructionsEn: row.instructions_en,
      prepSeconds: row.prep_seconds,
      speakSeconds: row.speak_seconds,
      rubricNotes: row.rubric_notes,
    });
    if (parsed.success) prompts.push(parsed.data);
  }

  if (prompts.length === 0) {
    return readLocalSpeakingListing();
  }

  return {
    dataSource: "supabase",
    contentVersion: "supabase-live",
    prompts,
  };
}
