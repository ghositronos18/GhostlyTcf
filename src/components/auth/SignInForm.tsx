"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

interface SignInFormProps {
  supabaseConfigured: boolean;
  initialError?: string | null;
  nextPath?: string;
  initialMode?: "signin" | "signup";
}

export function SignInForm({
  supabaseConfigured,
  initialError = null,
  nextPath = "/dashboard",
  initialMode = "signin",
}: SignInFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);

  const mergeGuestProgress = async () => {
    try {
      await fetch("/api/guest/merge", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      // Authentication may succeed before merge; progress merge remains retryable.
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError("Supabase is not configured yet in .env.local.");
      return;
    }

    setLoading(true);
    const redirectTo = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(nextPath)}`;
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "Supabase is still using placeholder credentials in .env.local. Use the Local Dashboard Preview link below or add your Supabase keys.",
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        await mergeGuestProgress();
        router.push(nextPath);
        router.refresh();
      } else if (mode === "signup") {
        const emailRedirectTo = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(nextPath)}`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session) {
          await mergeGuestProgress();
          router.push(nextPath);
          router.refresh();
        } else {
          setNotice(
            "Check your inbox to verify your email address before signing in.",
          );
        }
      } else {
        const redirectTo = `${window.location.origin}/api/auth/callback?next=/reset-password`;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo },
        );
        if (resetError) {
          setError(resetError.message);
          return;
        }
        setNotice("Password reset instructions sent if an account exists for that email.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl sm:p-8">
      <div className="text-center">
        <h1 className="font-serif text-2xl font-semibold">
          {mode === "signin"
            ? "Sign in to GhostlyTCF"
            : mode === "signup"
              ? "Create your free account"
              : "Reset your password"}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Free accounts never expire. No credit card required.
        </p>
      </div>

      {!supabaseConfigured && (
        <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-300">
          <p className="font-semibold">Local Preview Mode</p>
          <p className="mt-1">
            <code>NEXT_PUBLIC_SUPABASE_URL</code> is still set to its placeholder value.
            Configure Supabase in <code>.env.local</code> for live authentication, or preview
            the dashboard directly:
          </p>
          <Link
            href="/dashboard"
            className="mt-2 inline-block font-semibold text-sky-400 underline underline-offset-2"
          >
            Open Local Dashboard Preview →
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {mode !== "reset" && (
        <>
          <button
            type="button"
            disabled={loading || !supabaseConfigured}
            onClick={handleGoogleSignIn}
            className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:border-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continue with Google
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            <span>or email</span>
            <span className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-xs font-medium text-[var(--text-secondary)]">
            Email address
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {mode !== "reset" && (
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Password
              </label>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode("reset");
                  }}
                  className="text-xs text-sky-400 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !supabaseConfigured}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {mode === "signin"
            ? "Sign In"
            : mode === "signup"
              ? "Create Free Account"
              : "Send Reset Link"}
        </button>
      </form>

      <div className="mt-5 text-center text-xs text-[var(--text-secondary)]">
        {mode === "signin" ? (
          <>
            New to GhostlyTCF?{" "}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setMode("signup");
              }}
              className="font-medium text-sky-400 hover:underline"
            >
              Create a free account
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setMode("signin");
              }}
              className="font-medium text-sky-400 hover:underline"
            >
              Sign in
            </button>
          </>
        )}
      </div>
    </div>
  );
}
