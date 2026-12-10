import "server-only";

import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export async function requireAdminUser() {
  const { user, supabaseConfigured } = await getAuthenticatedUser();
  if (!supabaseConfigured || !isAdminEmail(user?.email)) notFound();
  return user!;
}

export async function requireAdminApi() {
  const { user, supabaseConfigured } = await getAuthenticatedUser();
  if (!supabaseConfigured || !isAdminEmail(user?.email)) return null;
  return user;
}

export function adminNotFoundResponse(): NextResponse {
  return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
