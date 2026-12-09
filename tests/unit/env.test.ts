import { afterEach, describe, expect, it } from "vitest";
import {
  isPlaceholderValue,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  getSupabaseServiceRoleKey,
  shouldUseLocalDataFallback,
} from "@/lib/env";

describe("env and local fallback detection", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("identifies placeholder and missing values", () => {
    expect(isPlaceholderValue(undefined)).toBe(true);
    expect(isPlaceholderValue("")).toBe(true);
    expect(isPlaceholderValue("https://your-project-id.supabase.co")).toBe(true);
    expect(isPlaceholderValue("sb_publishable_placeholder")).toBe(true);
    expect(isPlaceholderValue("https://abcdef12345.supabase.co")).toBe(false);
  });

  it("activates local JSON fallback when Supabase URL is placeholder", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://your-project-id.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_placeholder";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_placeholder";

    expect(isSupabaseConfigured()).toBe(false);
    expect(isSupabaseAdminConfigured()).toBe(false);
    expect(shouldUseLocalDataFallback()).toBe(true);
  });

  it("accepts the canonical service-role key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://realproject123.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_real_key_123";
    delete process.env.SUPABASE_SECRET_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_real_key_123";

    expect(getSupabaseServiceRoleKey()).toBe("sb_secret_real_key_123");
    expect(isSupabaseAdminConfigured()).toBe(true);
  });

  it("disables fallback when valid Supabase credentials are provided", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://realproject123.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_real_key_123";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_real_key_123";

    expect(isSupabaseConfigured()).toBe(true);
    expect(isSupabaseAdminConfigured()).toBe(true);
    expect(shouldUseLocalDataFallback()).toBe(false);
  });
});
