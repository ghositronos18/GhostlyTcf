import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy | GhostlyTCF" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-serif text-3xl font-semibold">Privacy Policy</h1>

      <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
        This page is currently available in English. If a French translation is provided, the English version prevails in case of any difference.
      </p>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">1. Who we are</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          GhostlyTCF is an independent TCF Canada practice platform operated by GhostlyTCF. We are not affiliated with France Éducation international. TCF is a trademark of France Éducation international.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Contact us at <a href="mailto:ghostlytcf@gmail.com" className="text-sky-400 hover:underline">ghostlytcf@gmail.com</a>.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">2. What we collect</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We collect the information needed to operate and improve your practice experience, including:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>Your name and email address.</li>
          <li>Your profile name and profile photo if you sign in with Google.</li>
          <li>Your answers, scores and practice progress.</li>
          <li>Guest progress stored in your browser.</li>
          <li>Your dark or light theme preference.</li>
          <li>Basic technical information, such as IP address and browser type, used for security and keeping the service running.</li>
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">3. How we use it</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We use the information we collect to provide practice, record and show your progress, keep accounts secure, keep the service running, and respond to you.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">4. What we never do</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We never sell your data and we do not use advertising trackers. We never store card numbers.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">5. Cookies and local storage</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We use sign-in session storage, guest progress storage, theme preference storage, and offline caching that lets the installed app load faster and work offline.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We do not use analytics cookies or advertising cookies.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">6. AI Speaking</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          AI Speaking is planned. When it becomes available, recordings will be processed by a third-party AI provider. AI feedback will be an estimate and not an official TCF result.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">7. Sharing</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We share information by category with service providers that help with sign-in, hosting, AI feedback when available, and payments when available. These providers may process data in other countries.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We disclose information only when the law requires it.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">8. Payments</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Payments are not currently available. Refund terms will be published before any paid feature is offered. When payments become available, they will be handled by a secure payment provider, and we will never store card numbers.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">9. Retention</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Account data is kept while the account is active. After account closure, it is deleted within 30 days. Backup copies may remain for up to 90 days before permanent removal. Any guest information we hold is kept for up to 30 days.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">10. Your rights</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          For access, export, correction or deletion, email <a href="mailto:ghostlytcf@gmail.com" className="text-sky-400 hover:underline">ghostlytcf@gmail.com</a>. We respond within 30 days.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">11. Minimum age</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          You must be at least 16 years old. Anyone under 16 needs a parent or guardian to create or approve the account and accept the terms on the child&apos;s behalf.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">12. Changes to this policy</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          We will post updates on this page with a new &quot;Last updated&quot; date.
        </p>
      </section>

      <p className="mt-10 text-sm text-[var(--text-secondary)]">Last updated: 10 December 2026</p>
    </main>
  );
}
