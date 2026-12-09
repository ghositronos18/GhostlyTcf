"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  BookOpenText,
  Headphones,
  LayoutDashboard,
  Layers,
  LogOut,
  Mic,
  PenLine,
  TrendingUp,
  UserCircle2,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

interface DashboardShellProps {
  children: React.ReactNode;
  userEmail: string | null;
  aiCreditBalance: number;
  hasUniqueUnlock: boolean;
  localPreviewMode: boolean;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/listening", label: "Listening", icon: Headphones },
  { href: "/dashboard/reading", label: "Reading", icon: BookOpenText },
  { href: "/dashboard/writing", label: "Writing", icon: PenLine },
  { href: "/dashboard/progress", label: "Progress", icon: TrendingUp },
  { href: "/dashboard/unique", label: "Unique Qs", icon: Layers },
  { href: "/dashboard/speaking", label: "AI Speaking", icon: Mic },
  { href: "/dashboard/account", label: "Account", icon: UserCircle2 },
];

export function DashboardShell({
  children,
  userEmail,
  aiCreditBalance,
  hasUniqueUnlock,
  localPreviewMode,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const handleSignOut = async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.push("/signin");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {localPreviewMode && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-300">
          Local Preview Mode — falling back to <code className="font-mono">/data/*.json</code>{" "}
          (configure Supabase in <code className="font-mono">.env.local</code> for live auth &amp; sync).
        </div>
      )}

      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-5 lg:flex lg:min-h-screen lg:flex-col lg:justify-between">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-lg font-semibold"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-serif">GhostlyTCF</span>
            </Link>

            <nav aria-label="Dashboard navigation" className="mt-8 space-y-1">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">AI Credits</span>
                <span className="font-mono font-semibold text-amber-400">
                  {aiCreditBalance}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Unique Bank</span>
                <span className="font-mono font-semibold text-emerald-400">
                  {hasUniqueUnlock ? "Unlocked" : "Preview"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {userEmail ?? "Guest Preview"}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {localPreviewMode ? "Local Fallback" : "Free Account"}
                </p>
              </div>
              <ThemeToggle />
            </div>

            {!localPreviewMode && (
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            )}
          </div>
        </aside>

        {/* Mobile Header + Horizontal Scroll Tabs */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-md lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/" className="inline-flex items-center gap-2 font-serif text-base font-semibold">
              <BookOpen className="h-4 w-4 text-sky-400" aria-hidden="true" />
              GhostlyTCF
            </Link>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-1 font-mono text-xs text-amber-400">
                {aiCreditBalance} cr
              </span>
              <ThemeToggle />
            </div>
          </div>
          <nav
            aria-label="Mobile dashboard navigation"
            className="flex gap-1.5 overflow-x-auto px-4 pb-3"
          >
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    active
                      ? "bg-sky-500 text-slate-950"
                      : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
