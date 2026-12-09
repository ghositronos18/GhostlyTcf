const PLACEHOLDER_MARKERS = [
  "your-project-id",
  "placeholder",
  "example.supabase.co",
  "<project-ref>",
];

export function isPlaceholderValue(value: string | undefined | null): boolean {
  if (!value) return true;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  return PLACEHOLDER_MARKERS.some((marker) => normalized.includes(marker));
}

export function isValidSupabaseUrl(value: string | undefined | null): boolean {
  if (isPlaceholderValue(value)) return false;
  try {
    const parsed = new URL(value!.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return isValidSupabaseUrl(url) && !isPlaceholderValue(key);
}

export function getSupabaseServiceRoleKey(): string | null {
  const primary = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!isPlaceholderValue(primary)) return primary!;

  // Backward-compatible alias used by earlier GhostlyTCF setup docs.
  const legacy = process.env.SUPABASE_SECRET_KEY?.trim();
  return isPlaceholderValue(legacy) ? null : legacy!;
}

export function isSupabaseAdminConfigured(): boolean {
  return isSupabaseConfigured() && getSupabaseServiceRoleKey() !== null;
}

export function shouldUseLocalDataFallback(): boolean {
  return !isSupabaseConfigured();
}

export function getPublicSupabaseConfig(): { url: string; publishableKey: string } | null {
  if (!isSupabaseConfigured()) return null;
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim(),
  };
}

export function getAppUrl(): string {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}
