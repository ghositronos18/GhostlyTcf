import { NextResponse } from "next/server";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  const adminConfigured = isSupabaseAdminConfigured();

  let dbConnected = false;
  if (adminConfigured) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      const { error } = await admin.from("products").select("code").limit(1);
      dbConnected = !error;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      service: "ghostly-tcf",
      mode: supabaseConfigured ? "supabase" : "local_json_fallback",
      supabaseConfigured,
      dbConnected,
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
