import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdminEmail } from "@/lib/admin/auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const NAV = [
  ["/admin", "Overview"],
  ["/admin/questions", "Questions"],
  ["/admin/flags", "Flags"],
  ["/admin/users", "Users"],
  ["/admin/payments", "Payments"],
  ["/admin/ai-usage", "AI Usage"],
  ["/admin/settings", "Settings"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, supabaseConfigured } = await getAuthenticatedUser();
  if (!supabaseConfigured || !isAdminEmail(user?.email)) notFound();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/admin" className="font-serif text-lg font-semibold">GhostlyTCF Admin</Link>
          <span className="truncate text-xs text-[var(--text-secondary)]">{user?.email}</span>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Admin navigation" className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="shrink-0 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:block">
              {label}
            </Link>
          ))}
        </nav>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
