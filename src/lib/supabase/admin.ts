import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicSupabaseConfig, getSupabaseServiceRoleKey, isSupabaseAdminConfigured } from "@/lib/env";

export function createAdminSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseAdminConfigured()) return null;
  const config = getPublicSupabaseConfig();
  const secretKey = getSupabaseServiceRoleKey();
  if (!config || !secretKey) return null;

  return createClient(config.url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
