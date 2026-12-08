import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getPublicSupabaseConfig, isSupabaseConfigured } from "@/lib/env";

export async function createServerSupabaseClient(): Promise<SupabaseClient | null> {
  const config = getPublicSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot mutate cookies directly; middleware handles refresh.
        }
      },
    },
  });
}

export async function getAuthenticatedUser(): Promise<{
  user: User | null;
  supabaseConfigured: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { user: null, supabaseConfigured: false };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { user: null, supabaseConfigured: false };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    return { user: null, supabaseConfigured: true };
  }

  return { user, supabaseConfigured: true };
}
