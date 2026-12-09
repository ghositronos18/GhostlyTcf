import type { PublicWritingPrompt } from "@/lib/content/public";

/**
 * Client-side filter helpers for the Writing library.
 *
 * Content is French, so search is accent-insensitive: both the query and every
 * searchable field are normalised to NFD, stripped of combining marks, and
 * lower-cased. A user typing `demenagement` still matches `déménagement`.
 */

export type TacheFilter = 0 | 1 | 2 | 3;

export interface PromptFilters {
  tache: TacheFilter;
  query: string;
  savedOnly: boolean;
  savedIds: ReadonlySet<string>;
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function searchableText(prompt: PublicWritingPrompt): string {
  return normalizeSearchText(
    [
      prompt.titleFr,
      prompt.category,
      prompt.instructionsFr,
      prompt.instructionsEn ?? "",
    ].join(" "),
  );
}

/**
 * Applies the tâche tab, free-text search, and saved-only filter.
 * The input order is preserved so the library's tache/id ordering survives.
 */
export function filterPrompts(
  prompts: readonly PublicWritingPrompt[],
  filters: PromptFilters,
): PublicWritingPrompt[] {
  const needle = normalizeSearchText(filters.query);

  return prompts.filter((prompt) => {
    if (filters.tache !== 0 && prompt.tache !== filters.tache) return false;
    if (filters.savedOnly && !filters.savedIds.has(prompt.id)) return false;
    if (needle && !searchableText(prompt).includes(needle)) return false;
    return true;
  });
}

export interface TacheCounts {
  all: number;
  tache1: number;
  tache2: number;
  tache3: number;
}

export function countByTache(
  prompts: readonly PublicWritingPrompt[],
): TacheCounts {
  return prompts.reduce<TacheCounts>(
    (counts, prompt) => {
      counts.all += 1;
      if (prompt.tache === 1) counts.tache1 += 1;
      if (prompt.tache === 2) counts.tache2 += 1;
      if (prompt.tache === 3) counts.tache3 += 1;
      return counts;
    },
    { all: 0, tache1: 0, tache2: 0, tache3: 0 },
  );
}

export function countForTache(
  counts: TacheCounts,
  tache: TacheFilter,
): number {
  switch (tache) {
    case 1:
      return counts.tache1;
    case 2:
      return counts.tache2;
    case 3:
      return counts.tache3;
    default:
      return counts.all;
  }
}

export function formatWordRange(minWords: number, maxWords: number): string {
  return `${minWords}\u2013${maxWords} words`;
}

/** Parses an untrusted `?tache=` value. Anything unknown means "all". */
export function parseTacheParam(value: string | string[] | undefined): TacheFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "1") return 1;
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  return 0;
}
