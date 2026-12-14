// src/app/api/payments/verify/route.ts
// Task D v1.5.5 + v1.5.6 — verify by tx_ref -> resolve via verify_by_reference -> 5-check pipeline
// Returns v1.5.5 §11 schema: { status, txRef, productId, creditsAdded, hasUniqueBank, nextExpiry, batches, message }

import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const FLW_BASE = "https://api.flutterwave.com/v3";

async function flwVerifyByRef(txRef: string) {
  const res = await fetch(`${FLW_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, {
    headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` }, cache: "no-store",
  });
  if (!res.ok) return null;
  const j = await res.json();
  return j?.data ?? null;
}
async function flwVerifyById(id: string) {
  const res = await fetch(`${FLW_BASE}/transactions/${encodeURIComponent(id)}/verify`, {
    headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` }, cache: "no-store",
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

    const body = await req.json().catch(() => ({}));
    const txRef = String(body.txRef || body.tx_ref || "");
    if (!txRef) return NextResponse.json({ status: "not_found", message: "Missing txRef" }, { status: 400 });

    const { data: intent } = await supabaseAdmin.from("payment_intents").select("*").eq("tx_ref", txRef).maybeSingle();
    if (!intent) return NextResponse.json({ status: "not_found", txRef, message: "Payment not found" }, { status: 404 });
    if (intent.user_id !== user.id) return NextResponse.json({ status: "not_found", txRef, message: "Payment not found" }, { status: 404 });

    // Already terminal
    if (intent.status === "completed") {
      const { data: batches } = await supabaseAdmin.from("credit_batches").select("id, credits_remaining, expires_at").eq("user_id", user.id).eq("status", "active").order("expires_at", { ascending: true });
      const nextExpiry = batches?.length ? batches[0]?.expires_at ?? null : null;
      return NextResponse.json({ status: "completed", txRef, productId: intent.product_id, creditsAdded: intent.credits_to_add, hasUniqueBank: intent.unlocks_unique_bank, nextExpiry, batches: batches ?? [], message: "Payment confirmed" });
    }
    if (["fraud_flagged", "failed", "expired", "late_payment", "refunded"].includes(intent.status)) {
      return NextResponse.json({ status: intent.status, txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: `Payment ${intent.status}` });
    }

    // Pending: resolve via verify_by_reference -> then verify by ID (v1.5.6 Fix 1)
    const byRef = await flwVerifyByRef(txRef);
    if (!byRef) return NextResponse.json({ status: "pending", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Still processing" });

    // Late payment: intent expired by time but payment succeeded
    const intentExpiredByTime = new Date(intent.expires_at).getTime() < Date.now();
    if (intentExpiredByTime && byRef.status === "successful") {
      await supabaseAdmin.from("payment_intents").update({ status: "late_payment" }).eq("tx_ref", txRef);
      return NextResponse.json({ status: "late_payment", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Payment received after expiry. Under manual review." });
    }

    if (byRef.status !== "successful") {
      return NextResponse.json({ status: "pending", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Still processing" });
    }

    // Now verify by ID (same 5-check pipeline as webhook)
    const byId = await flwVerifyById(String(byRef.id));
    if (!byId || byId.status !== "successful") return NextResponse.json({ status: "pending", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Still processing" });
    if (byId.tx_ref !== txRef) {
      await supabaseAdmin.from("payment_intents").update({ status: "fraud_flagged" }).eq("tx_ref", txRef);
      return NextResponse.json({ status: "fraud_flagged", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Payment flagged. Contact support." });
    }

    // Fulfill via RPC — RPC checks currency, amount exact, transaction-ID uniqueness
    const { data: fulfill, error: fulfillErr } = await supabaseAdmin.rpc("fulfill_verified_payment", {
      p_tx_ref: txRef,
      p_flw_transaction_id: String(byId.id),
      p_paid_amount: Number(byId.amount),
      p_paid_currency: String(byId.currency),
    });
    if (fulfillErr) {
      console.error("Fulfill error", fulfillErr);
      return NextResponse.json({ status: "pending", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Verification retry" }, { status: 500 });
    }
    if (fulfill === "fraud_flagged") return NextResponse.json({ status: "fraud_flagged", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Payment flagged. Contact support." });
    if (fulfill !== "completed") return NextResponse.json({ status: "pending", txRef, productId: intent.product_id, creditsAdded: 0, hasUniqueBank: false, nextExpiry: null, batches: [], message: "Still processing" });

    const { data: batches } = await supabaseAdmin.from("credit_batches").select("id, credits_remaining, expires_at").eq("user_id", user.id).eq("status", "active").order("expires_at", { ascending: true });
    const nextExpiry = batches?.length ? batches[0]?.expires_at ?? null : null;
    return NextResponse.json({ status: "completed", txRef, productId: intent.product_id, creditsAdded: intent.credits_to_add, hasUniqueBank: intent.unlocks_unique_bank, nextExpiry, batches: batches ?? [], message: "Payment confirmed" });
  } catch (e) {
    console.error("Verify failed", e);
    return NextResponse.json({ error: "Verify failed" }, { status: 500 });
  }
}
