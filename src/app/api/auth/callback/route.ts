import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { GUEST_COOKIE_NAME, guestTokenHash, verifySignedGuestCookie } from "@/lib/guest/cookie";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

  if (!code) {
    return NextResponse.redirect(`${origin}/signin?error=missing_auth_code`);
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/signin?error=supabase_not_configured`);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/signin?error=auth_exchange_failed`);
  }

  const { data: authData } = await supabase.auth.getUser();
  const signed = request.cookies.get(GUEST_COOKIE_NAME)?.value;
  const token = signed ? verifySignedGuestCookie(signed) : null;
  const hash = token ? guestTokenHash(token) : null;
  if (authData.user && hash) {
    const admin = createAdminSupabaseClient();
    await admin?.rpc("merge_guest_attempt", {
      p_token_hash: hash,
      p_user_id: authData.user.id,
    });
  }

  return NextResponse.redirect(`${origin}${safeNext}`);
}
