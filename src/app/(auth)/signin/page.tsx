import { SiteHeader } from "@/components/layout/SiteHeader";
import { SignInForm } from "@/components/auth/SignInForm";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; mode?: string }>;
}) {
  const params = await searchParams;
  const supabaseConfigured = isSupabaseConfigured();
  const initialMode = params.mode === "signup" ? "signup" : "signin";
  const nextPath =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/dashboard";

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SiteHeader localPreviewMode={!supabaseConfigured} />
      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl items-center justify-center px-4 py-12">
        <SignInForm
          supabaseConfigured={supabaseConfigured}
          initialError={params.error ?? null}
          nextPath={nextPath}
          initialMode={initialMode}
        />
      </main>
    </div>
  );
}
