"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function GuestEntryButton({ label = "Try a Practice Session" }: { label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/guest/session", { method: "POST", credentials: "same-origin" });
      if (!response.ok) {
        setError("Guest trial could not be started. Please try again.");
        return;
      }
      router.push("/dashboard/reading");
    } catch {
      setError("Guest trial could not be started. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void start()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] transition hover:border-sky-500/40 disabled:opacity-60">
        {loading ? "Starting trial…" : label}
      </button>
      {error ? <p role="alert" className="mt-2 text-xs text-rose-400">{error}</p> : null}
    </div>
  );
}
