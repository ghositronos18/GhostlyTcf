import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Published-version lookup shared by every server-side reader.
 *
 * Content tables have no anon/authenticated policies (see migration 002), so
 * only the service-role client can read them. Draft imports must stay
 * invisible: every query joins through this list of published versions.
 *
 * Returns `null` when the lookup itself fails, so callers can keep their
 * existing fallback behaviour instead of throwing.
 */

export interface PublishedVersionInfo {
  version: string;
  publishedAt: string | null;
}

export async function fetchPublishedVersions(
  admin: SupabaseClient,
): Promise<PublishedVersionInfo[] | null> {
  const { data, error } = await admin
    .from("content_versions")
    .select("version, published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false });

  if (error) return null;

  return (data ?? []).map((row) => ({
    version: row.version as string,
    publishedAt: (row.published_at as string | null) ?? null,
  }));
}

/** Newest-first published version identifiers, or `null` on lookup failure. */
export async function getPublishedVersionKeys(
  admin: SupabaseClient,
): Promise<string[] | null> {
  const versions = await fetchPublishedVersions(admin);
  if (versions === null) return null;
  return versions.map((entry) => entry.version);
}
