import Link from "next/link";
import { BookOpen } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface SiteHeaderProps {
  isAuthenticated?: boolean;
  localPreviewMode?: boolean;
}

export function SiteHeader({
  isAuthenticated = false,
  localPreviewMode = false,
}: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-serif">GhostlyTCF</span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 text-sm font-medium text-[var(--text-secondary)] md:flex"
        >
          <a href="#features" className="transition hover:text-[var(--text-primary)]">
            Features
          </a>
          <a href="#pricing" className="transition hover:text-[var(--text-primary)]">
            Pricing
          </a>
          <a href="#mission" className="transition hover:text-[var(--text-primary)]">
            Mission
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          {isAuthenticated || localPreviewMode ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              {localPreviewMode && !isAuthenticated ? "Preview Dashboard" : "Dashboard"}
            </Link>
          ) : (
            <Link
              href="/signin"
              className="inline-flex items-center rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
