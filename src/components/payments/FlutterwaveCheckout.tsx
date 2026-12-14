"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CreditCard, Loader2, Lock, Smartphone } from "lucide-react";
import {
  formatCatalogPrice,
  SUPPORTED_CURRENCIES,
  type CatalogProduct,
  type ProductId,
  type SupportedCurrency,
} from "@/lib/payments-catalog";

interface FlutterwaveCheckoutProps {
  products: readonly CatalogProduct[];
  hasUniqueBank: boolean;
  defaultProductId?: ProductId;
  onPendingTxRef?: (txRef: string, message?: string) => void;
}

const CAMEROON_PHONE_RE = /^237[67]\d{8}$/;

export function FlutterwaveCheckout({
  products,
  hasUniqueBank,
  defaultProductId,
  onPendingTxRef,
}: FlutterwaveCheckoutProps) {
  const router = useRouter();

  const initialProduct: ProductId =
    defaultProductId ??
    (hasUniqueBank ? "ai_token_pack_5" : "unique_bank_unlock");

  const [selectedProduct, setSelectedProduct] =
    useState<ProductId>(initialProduct);
  const [currency, setCurrency] = useState<SupportedCurrency>("XAF");
  const [network, setNetwork] = useState<"" | "MTN" | "Orange">("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const activeProduct =
    products.find((p) => p.id === selectedProduct) ?? products[0];
  const isUniqueLockedOut =
    selectedProduct === "unique_bank_unlock" && hasUniqueBank;

  const trimmedPhone = phone.replace(/\s+/g, "");
  const wantsXafMobile =
    currency === "XAF" && (trimmedPhone.length > 0 || network !== "");

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (isUniqueLockedOut) {
      setErrorMessage("Unique Bank is already unlocked for your account.");
      return;
    }

    if (wantsXafMobile) {
      if (!network) {
        setErrorMessage("Select MTN or Orange for Cameroon Mobile Money.");
        return;
      }
      if (!CAMEROON_PHONE_RE.test(trimmedPhone)) {
        setErrorMessage(
          "Enter a valid Cameroon phone number in format 2376XXXXXXXX or 2377XXXXXXXX.",
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: Record<string, string> = {
        productId: selectedProduct,
        currency,
      };
      if (wantsXafMobile) {
        payload.phone = trimmedPhone;
        payload.network = network;
      }

      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        txRef?: string;
        status?: string;
        checkoutUrl?: string | null;
        flwRef?: string | null;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(
          data.error || data.message || "Could not start checkout.",
        );
        return;
      }

      if (data.status === "completed") {
        setInfoMessage("Payment already confirmed.");
        router.refresh();
        if (data.txRef) onPendingTxRef?.(data.txRef);
        return;
      }

      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (data.txRef) {
        const msg = data.message || "Approve the prompt on your phone";
        setInfoMessage(msg);
        onPendingTxRef?.(data.txRef, msg);
        return;
      }

      setErrorMessage("Unexpected checkout response. Please try again.");
    } catch {
      setErrorMessage("Network error starting checkout. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!activeProduct) return null;

  return (
    <form
      onSubmit={handleCheckout}
      className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
            Flutterwave Checkout
          </p>
          <h2 className="mt-1 text-lg font-semibold">
            Unlock Unique Bank or AI Speaking Credits
          </h2>
        </div>

        {/* Currency Selector */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Currency">
          {SUPPORTED_CURRENCIES.map((cur) => (
            <button
              key={cur}
              type="button"
              onClick={() => {
                setCurrency(cur);
                setErrorMessage(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                currency === cur
                  ? "bg-sky-500 text-slate-950"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {cur}
            </button>
          ))}
        </div>
      </div>

      {/* Product Selector (3 locked products, prices from server catalog) */}
      <div className="grid gap-3 md:grid-cols-3">
        {products.map((product) => {
          const isSelected = selectedProduct === product.id;
          const unlocked =
            product.id === "unique_bank_unlock" && hasUniqueBank;
          return (
            <button
              key={product.id}
              type="button"
              onClick={() => {
                setSelectedProduct(product.id);
                setErrorMessage(null);
              }}
              className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                isSelected
                  ? "border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/40"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-sky-500/40"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-sky-400">
                    {product.unlocksUnique
                      ? "One-Time"
                      : `${product.credits} Credits`}
                  </span>
                  {unlocked ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                      <Check className="h-3 w-3" /> Unlocked
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-sm font-semibold">{product.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {product.tagline}
                </p>
              </div>
              <p className="mt-3 font-mono text-lg font-bold">
                {formatCatalogPrice(product.prices[currency], currency)}
              </p>
            </button>
          );
        })}
      </div>

      {/* XAF Mobile Money Direct Charge (optional) vs Hosted Checkout */}
      {currency === "XAF" ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
            <Smartphone className="h-4 w-4 text-amber-400" />
            <span>
              Cameroon Mobile Money (Direct Charge) — or leave blank for Hosted
              Checkout
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="flw-network"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Mobile Money Network (optional)
              </label>
              <select
                id="flw-network"
                value={network}
                onChange={(e) =>
                  setNetwork(e.target.value as "" | "MTN" | "Orange")
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
              >
                <option value="">Hosted Checkout (Card / Other)</option>
                <option value="MTN">MTN Mobile Money</option>
                <option value="Orange">Orange Money</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="flw-phone"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Cameroon Phone (2376XXXXXXXX)
              </label>
              <input
                id="flw-phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="2376XXXXXXXX"
                pattern="^237[67]\d{8}$"
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <CreditCard className="h-4 w-4 shrink-0 text-sky-400" />
          <span>
            {currency} payments use Flutterwave Hosted Checkout. You will be
            redirected securely and returned here for automatic verification.
          </span>
        </div>
      )}

      {errorMessage ? (
        <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMessage}
        </p>
      ) : null}

      {infoMessage ? (
        <p className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          {infoMessage}
        </p>
      ) : null}

      <div className="flex flex-col items-start justify-between gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center">
        <div className="text-xs text-[var(--text-secondary)]">
          Total from server catalog:{" "}
          <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
            {formatCatalogPrice(activeProduct.prices[currency], currency)}
          </span>
        </div>

        <button
          type="submit"
          disabled={submitting || isUniqueLockedOut}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isUniqueLockedOut ? (
            <Lock className="h-4 w-4" />
          ) : null}
          {isUniqueLockedOut
            ? "Unique Bank Unlocked"
            : wantsXafMobile
              ? `Pay ${formatCatalogPrice(activeProduct.prices[currency], currency)} via ${network || "Mobile Money"}`
              : `Continue to Flutterwave (${formatCatalogPrice(activeProduct.prices[currency], currency)})`}
        </button>
      </div>
    </form>
  );
}
