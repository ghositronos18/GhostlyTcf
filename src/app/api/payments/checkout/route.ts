// src/app/api/payments/checkout/route.ts
// Task D v1.5.5 + v1.5.6 — APPROVED v1.5.6 + PRICES
// Env: FLW_SECRET_KEY, APP_ORIGIN (never paste secrets). Test mode only until owner enables live.

import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Currency = "XAF" | "USD" | "EUR" | "CAD";
type ProductId = "unique_bank_unlock" | "ai_token_pack_5" | "ai_token_pack_15";

const CATALOG: Record<ProductId, { credits: number; unlocksUnique: boolean; prices: Record<Currency, number> }> = {
  unique_bank_unlock: { credits: 0, unlocksUnique: true, prices: { XAF: 8000, USD: 14, EUR: 13, CAD: 19 } },
  ai_token_pack_5: { credits: 5, unlocksUnique: false, prices: { XAF: 2500, USD: 5, EUR: 5, CAD: 7 } },
  ai_token_pack_15: { credits: 15, unlocksUnique: false, prices: { XAF: 6500, USD: 12, EUR: 11, CAD: 16 } },
};

const FLW_BASE = "https://api.flutterwave.com/v3";

async function flwVerifyByRef(txRef: string) {
  const res = await fetch(`${FLW_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, {
    headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const j = await res.json();
  return j?.data ?? null;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.FLW_SECRET_KEY) return NextResponse.json({ error: "Payments not configured" }, { status: 500 });
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const body = await req.json();
    const productId = body.productId as ProductId;
    const currency = String(body.currency || "").toUpperCase() as Currency;
    const phone = body.phone ? String(body.phone) : null;
    const network = body.network ? String(body.network) : null;

    if (!CATALOG[productId]) return NextResponse.json({ error: "Invalid product" }, { status: 400 });
    if (!["XAF", "USD", "EUR", "CAD"].includes(currency)) return NextResponse.json({ error: "Unsupported currency" }, { status: 400 });

    const product = CATALOG[productId];
    const amount = product.prices[currency];
    const isXAFMobile = currency === "XAF" && phone && network;

    if (currency === "XAF" && (phone || network)) {
      if (!phone || !/^237[67]\d{8}$/.test(phone)) return NextResponse.json({ error: "Valid Cameroon phone required (2376XXXXXXXX / 2377XXXXXXXX)" }, { status: 400 });
      if (!["MTN", "Orange"].includes(network!)) return NextResponse.json({ error: "Network must be MTN or Orange" }, { status: 400 });
    }
    // XAF without phone/network falls through to hosted checkout (not Mobile Money direct charge)

    // Already unlocked?
    if (productId === "unique_bank_unlock") {
      const { data: profile } = await supabaseAdmin.from("profiles").select("has_unique_bank").eq("id", user.id).single();
      if (profile?.has_unique_bank) return NextResponse.json({ error: "Unique Bank already unlocked" }, { status: 409 });
    }

    // v1.5.6 Fix 4: 30s pending replacement
    const { data: existing } = await supabaseAdmin.from("payment_intents").select("*").eq("user_id", user.id).eq("product_id", productId).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing) {
      const ageMs = Date.now() - new Date(existing.created_at).getTime();
      if (ageMs < 30_000) {
        return NextResponse.json({ txRef: existing.tx_ref, status: "pending", checkoutUrl: existing.checkout_url ?? null, message: "Existing checkout in progress" });
      }
      // >=30s: quick check old tx_ref (single call, no double fetch)
      const oldData = await flwVerifyByRef(existing.tx_ref);
      if (oldData === null) {
        return NextResponse.json({ error: "Could not check previous payment. Try again in 30 seconds." }, { status: 503 });
      }
      if (oldData.status === "successful" && oldData.tx_ref === existing.tx_ref) {
        const { data: fulfill } = await supabaseAdmin.rpc("fulfill_verified_payment", {
          p_tx_ref: existing.tx_ref,
          p_flw_transaction_id: String(oldData.id),
          p_paid_amount: Number(oldData.amount),
          p_paid_currency: String(oldData.currency),
        });
        if (fulfill === "completed") return NextResponse.json({ txRef: existing.tx_ref, status: "completed" });
        // If fulfill returned fraud_flagged, do not create new — surface it
        if (fulfill === "fraud_flagged") return NextResponse.json({ txRef: existing.tx_ref, status: "fraud_flagged", message: "Payment flagged. Contact support." }, { status: 402 });
      }
      await supabaseAdmin.from("payment_intents").update({ status: "expired", completed_at: new Date().toISOString() }).eq("tx_ref", existing.tx_ref);
    }

    const txRef = `ghostly-${crypto.randomUUID()}`;
    const appOrigin = process.env.APP_ORIGIN || process.env.NEXT_PUBLIC_APP_URL || "";
    const redirectUrl = `${appOrigin}/dashboard?payment=verifying&tx_ref=${encodeURIComponent(txRef)}`;

    const { error: insertErr } = await supabaseAdmin.from("payment_intents").insert({
      tx_ref: txRef,
      user_id: user.id,
      product_id: productId,
      expected_amount: amount,
      expected_currency: currency,
      credits_to_add: product.credits,
      unlocks_unique_bank: product.unlocksUnique,
      status: "pending",
      flw_transaction_id: null, // v1.5.6 Fix 1: stays NULL until verification succeeds
      flw_ref: null,
      flw_payment_method: isXAFMobile ? "mobile_money_franco" : "hosted",
      flw_phone: isXAFMobile ? phone : null,
      flw_network: isXAFMobile ? network : null,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    if (insertErr) {
      // Race: another pending was created in parallel -> return it
      if (String(insertErr.message).includes("ux_pending_intent") || String(insertErr.code) === "23505") {
        const { data: dup } = await supabaseAdmin.from("payment_intents").select("*").eq("user_id", user.id).eq("product_id", productId).eq("status", "pending").order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (dup) return NextResponse.json({ txRef: dup.tx_ref, status: "pending" });
      }
      console.error("Intent insert failed", insertErr);
      return NextResponse.json({ error: "Could not create payment" }, { status: 500 });
    }

    // Call Flutterwave
    let flwRes: Response;
    if (isXAFMobile) {
      // v1.5.5 §5B: direct charge
      flwRes = await fetch(`${FLW_BASE}/charges?type=mobile_money_franco`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          tx_ref: txRef, amount, currency, country: "CM",
          phone_number: phone, network, email: user.email,
          redirect_url: redirectUrl,
          meta: { ghostlytcf_user_id: user.id, ghostlytcf_payment_id: txRef, ghostlytcf_product_id: productId, expected_currency: currency, expected_amount: amount },
        }),
      });
    } else {
      flwRes = await fetch(`${FLW_BASE}/payments`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          tx_ref: txRef, amount, currency, redirect_url: redirectUrl,
          customer: { email: user.email },
          meta: { ghostlytcf_user_id: user.id, ghostlytcf_payment_id: txRef, ghostlytcf_product_id: productId, expected_currency: currency, expected_amount: amount },
        }),
      });
    }

    const flwJson = await flwRes.json().catch(() => null);
    if (!flwRes.ok || flwJson?.status !== "success") {
      await supabaseAdmin.from("payment_intents").update({ status: "failed" }).eq("tx_ref", txRef);
      return NextResponse.json({ error: "Payment initiation failed" }, { status: 502 });
    }

    if (isXAFMobile) {
      // Store flw_ref only, NOT flw_transaction_id (v1.5.6 Fix 1)
      await supabaseAdmin.from("payment_intents").update({ flw_ref: flwJson?.data?.flw_ref ?? null }).eq("tx_ref", txRef);
      return NextResponse.json({ txRef, status: "pending", flwRef: flwJson?.data?.flw_ref ?? null, message: "Approve the prompt on your phone" });
    }

    const link = flwJson?.data?.link;
    if (!link) {
      await supabaseAdmin.from("payment_intents").update({ status: "failed" }).eq("tx_ref", txRef);
      return NextResponse.json({ error: "No checkout link returned" }, { status: 502 });
    }
    return NextResponse.json({ txRef, status: "pending", checkoutUrl: link });
  } catch (e) {
    console.error("Checkout failed", e);
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }
}
