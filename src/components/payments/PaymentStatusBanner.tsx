"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";

export type PaymentBannerState =
  | "idle"
  | "verifying"
  | "completed"
  | "delayed"
  | "cancelled"
  | "failed"
  | "fraud_flagged"
  | "expired"
  | "late_payment";

interface VerifyResponse {
  status?: string;
  txRef?: string;
  productId?: string;
  creditsAdded?: number;
  hasUniqueBank?: boolean;
  nextExpiry?: string | null;
  message?: string;
}

interface PaymentStatusBannerProps {
  activeTxRef?: string | null;
  promptHint?: string | null;
  onTerminalState?: (state: PaymentBannerState) => void;
}

const TERMINAL_STATES: ReadonlySet<PaymentBannerState> = new Set([
  "completed",
  "failed",
  "fraud_flagged",
  "expired",
  "late_payment",
  "cancelled",
]);

const POLL_INTERVAL_MS = 3000;
const DELAYED_THRESHOLD_MS = 60_000;

export function PaymentStatusBanner({
  activeTxRef = null,
  promptHint = null,
  onTerminalState,
}: PaymentStatusBannerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlTxRef = searchParams.get("tx_ref") || searchParams.get("txRef");
  const urlStatus = (searchParams.get("status") || "").toLowerCase();

  const txRef = activeTxRef || urlTxRef || null;
  const sourceKey = `${activeTxRef ?? ""}|${urlTxRef ?? ""}|${urlStatus}`;

  let baseState: PaymentBannerState = "idle";
  let baseHint: string | null = null;
  if (activeTxRef) {
    baseState = "verifying";
    baseHint = promptHint ?? "Approve the prompt on your phone.";
  } else if (urlStatus === "cancelled") {
    baseState = "cancelled";
  } else if (urlStatus === "failed") {
    baseState = "failed";
  } else if (urlTxRef) {
    baseState = "verifying";
  }

  const [override, setOverride] = useState<{
    key: string;
    state: PaymentBannerState;
    hint: string | null;
  } | null>(null);

  const bannerState =
    override && override.key === sourceKey ? override.state : baseState;
  const detailMessage =
    override && override.key === sourceKey ? override.hint : baseHint;

  const startedAtRef = useRef<{ key: string; ts: number } | null>(null);
  const isCheckingRef = useRef(false);

  const setBannerForKey = useCallback(
    (state: PaymentBannerState, hint: string | null = null) => {
      setOverride({ key: sourceKey, state, hint });
    },
    [sourceKey],
  );

  const verifyOnce = useCallback(
    async (refToCheck: string) => {
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;
      if (!startedAtRef.current || startedAtRef.current.key !== sourceKey) {
        startedAtRef.current = { key: sourceKey, ts: Date.now() };
      }

      try {
        const res = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txRef: refToCheck }),
        });

        const data = (await res.json().catch(() => ({}))) as VerifyResponse;
        const apiStatus = data.status;

        if (apiStatus === "completed") {
          setBannerForKey("completed");
          onTerminalState?.("completed");
          router.refresh();
          return;
        }
        if (apiStatus === "fraud_flagged") {
          setBannerForKey("fraud_flagged");
          onTerminalState?.("fraud_flagged");
          return;
        }
        if (apiStatus === "expired") {
          setBannerForKey("expired");
          onTerminalState?.("expired");
          return;
        }
        if (apiStatus === "late_payment") {
          setBannerForKey("late_payment");
          onTerminalState?.("late_payment");
          return;
        }
        if (apiStatus === "failed" || apiStatus === "not_found") {
          setBannerForKey("failed");
          onTerminalState?.("failed");
          return;
        }

        if (Date.now() - startedAtRef.current.ts >= DELAYED_THRESHOLD_MS) {
          setBannerForKey("delayed");
        }
      } catch {
        if (
          startedAtRef.current &&
          Date.now() - startedAtRef.current.ts >= DELAYED_THRESHOLD_MS
        ) {
          setBannerForKey("delayed");
        }
      } finally {
        isCheckingRef.current = false;
      }
    },
    [onTerminalState, router, setBannerForKey, sourceKey],
  );

  useEffect(() => {
    if (bannerState !== "verifying" || !txRef) return;
    if (TERMINAL_STATES.has(bannerState)) return;

    const initialTimer = window.setTimeout(() => {
      void verifyOnce(txRef);
    }, 0);
    const interval = window.setInterval(() => {
      void verifyOnce(txRef);
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [bannerState, txRef, verifyOnce]);

  if (bannerState === "idle") return null;

  const handleManualVerify = () => {
    if (!txRef) return;
    startedAtRef.current = { key: sourceKey, ts: Date.now() };
    setBannerForKey("verifying", detailMessage);
  };

  const handleDismiss = () => {
    setBannerForKey("idle", null);
  };

  const bannerConfig: Record<
    Exclude<PaymentBannerState, "idle">,
    {
      tone: string;
      title: string;
      body: string;
      icon: React.ReactNode;
    }
  > = {
    verifying: {
      tone: "border-sky-500/40 bg-sky-500/10 text-sky-200",
      title: "Verifying payment…",
      body:
        detailMessage ||
        "Checking payment confirmation with Flutterwave every 3 seconds.",
      icon: <Loader2 className="h-5 w-5 animate-spin text-sky-400" />,
    },
    completed: {
      tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
      title: "Payment confirmed! Credits unlocked.",
      body: "Your account balance and access have been updated.",
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-400" />,
    },
    delayed: {
      tone: "border-amber-500/40 bg-amber-500/10 text-amber-200",
      title: "Still processing. Verify now.",
      body: "Confirmation is taking longer than expected. Click Verify now to check again.",
      icon: <Clock className="h-5 w-5 text-amber-400" />,
    },
    cancelled: {
      tone: "border-slate-500/40 bg-slate-500/10 text-slate-200",
      title: "Payment cancelled. Try again.",
      body: "No charge was completed. You can start a new checkout whenever ready.",
      icon: <XCircle className="h-5 w-5 text-slate-400" />,
    },
    failed: {
      tone: "border-rose-500/40 bg-rose-500/10 text-rose-200",
      title: "Payment failed. Try again.",
      body: "The payment could not be verified or completed. Please try again.",
      icon: <XCircle className="h-5 w-5 text-rose-400" />,
    },
    fraud_flagged: {
      tone: "border-rose-500/50 bg-rose-500/15 text-rose-200",
      title: "Payment flagged. Contact support.",
      body: "Payment verification detected a mismatch. Do not retry; contact support with your reference.",
      icon: <AlertTriangle className="h-5 w-5 text-rose-400" />,
    },
    expired: {
      tone: "border-amber-500/40 bg-amber-500/10 text-amber-200",
      title: "Payment link expired. Start again.",
      body: "This checkout session expired before completion. Please start a new checkout.",
      icon: <Clock className="h-5 w-5 text-amber-400" />,
    },
    late_payment: {
      tone: "border-amber-500/40 bg-amber-500/10 text-amber-200",
      title: "Payment received after expiry.",
      body: "Payment received after expiry. Under manual review. Check email in 2 business days.",
      icon: <AlertTriangle className="h-5 w-5 text-amber-400" />,
    },
  };

  const current = bannerConfig[bannerState];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border p-4 ${current.tone}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0">{current.icon}</span>
          <div>
            <p className="text-sm font-semibold">{current.title}</p>
            <p className="mt-0.5 text-xs opacity-90">{current.body}</p>
            {txRef ? (
              <p className="mt-1 font-mono text-[11px] opacity-75">
                Ref: {txRef}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {bannerState === "delayed" && txRef ? (
            <button
              type="button"
              onClick={handleManualVerify}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verify now
            </button>
          ) : null}
          {TERMINAL_STATES.has(bannerState) ? (
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg border border-current/25 px-3 py-1.5 text-xs font-medium opacity-85 hover:opacity-100"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
