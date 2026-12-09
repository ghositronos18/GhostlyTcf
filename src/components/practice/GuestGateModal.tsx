"use client";

import Link from "next/link";
import { X } from "lucide-react";

export function GuestGateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true" aria-labelledby="guest-gate-title">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id="guest-gate-title" className="text-xl font-semibold">Continue with a free account</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Create a Free Account to Continue &amp; Save Your Progress.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signin?mode=signup&next=/dashboard/progress" className="rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400">
            Create Free Account
          </Link>
          <Link href="/signin?mode=signin&next=/dashboard/progress" className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-medium">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
