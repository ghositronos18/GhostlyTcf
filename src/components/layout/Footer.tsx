import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p>© 2026 GhostlyTCF. All Rights Reserved.</p>
          <p className="mt-1">Independent practice platform. Not affiliated with France Éducation international.</p>
        </div>
        <nav aria-label="Legal" className="flex items-center gap-4">
          <Link href="/privacy" className="hover:text-[var(--text-primary)] hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-[var(--text-primary)] hover:underline">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
