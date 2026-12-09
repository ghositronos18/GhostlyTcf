import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-serif text-3xl font-semibold">Privacy Policy</h1>
      <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
        This placeholder page will contain GhostlyTCF&apos;s full privacy policy.
      </p>
    </main>
  );
}
