import Link from "next/link";

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p>© {year} GhostlyTCF. All Rights Reserved.</p>
          <p className="mt-1">Independent practice platform. Not affiliated with France Éducation international.</p>
          <p className="mt-1">TCF Canada Preparation — Practice. Progress. Confidence.</p>
          <p className="mt-1">TCF is a trademark of France Éducation international.</p>
        </div>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-4">
          <Link href="/privacy" className="hover:text-[var(--text-primary)] hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-[var(--text-primary)] hover:underline">
            Terms
          </Link>
          <a href="mailto:ghostlytcf@gmail.com" className="hover:text-[var(--text-primary)] hover:underline">
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
