// src/app/api/webhooks/flutterwave/route.ts
// Task D v1.5.5 + v1.5.6 — verif-hash, claim, 5-check pipeline, 200/202/401/500
// Env: FLW_SECRET_KEY, FLW_WEBHOOK_HASH (never paste secrets)

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

const FLW_BASE = "https://api.flutterwave.com/v3";

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  try { return timingSafeEqual(ab, bb); } catch { return false; }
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
    const secret = process.env.FLW_WEBHOOK_HASH;
    if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });

    const verifHash = req.headers.get("verif-hash") ?? "";
    if (!safeEqual(verifHash, secret)) {
      // v1.5.5: invalid signature -> 401, no DB write, no processed marking
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body?.data) return NextResponse.json({ status: "rejected" }, { status: 200 });

    const data = body.data;
    const txId = String(data.id ?? "");
    const event = String(body.event ?? data.event ?? "charge.completed");
    const txRef = String(data.tx_ref ?? "");
    if (!txId) return NextResponse.json({ status: "rejected" }, { status: 200 });

    // Claim via UNIQUE (txId, event) — v1.5.5 §6.1, v1.5.6 unchanged
    const { data: claimed, error: claimErr } = await supabaseAdmin.from("flutterwave_webhook_events").insert({
      flutterwave_transaction_id: txId, event, tx_ref: txRef, payload: body,
      processing_status: "claimed", claimed_at: new Date().toISOString(), claimed_by: "webhook-worker-1", retry_count: 0,
    }).select().single();

    let eventId: string | null = claimed?.id ?? null;

    if (claimErr) {
      // Duplicate — check existing
      const { data: existing } = await supabaseAdmin.from("flutterwave_webhook_events").select("*").eq("flutterwave_transaction_id", txId).eq("event", event).maybeSingle();
      if (!existing) return NextResponse.json({ status: "retry" }, { status: 500 });
      eventId = existing.id;
      if (existing.processing_status === "processed") return NextResponse.json({ status: "duplicate" }, { status: 200 });
      if (existing.processing_status === "rejected") return NextResponse.json({ status: "duplicate_rejected" }, { status: 200 });
      if (existing.processing_status === "claimed") {
        const claimedAt = new Date(existing.claimed_at).getTime();
        if (Date.now() - claimedAt < 5 * 60 * 1000) {
          // v1.5.5 B6: in-progress duplicate -> 202, NOT 200, so Flutterwave retries
          return NextResponse.json({ status: "processing" }, { status: 202 });
        }
        // Stale claim -> recovery will reclaim; return 202 to trigger retry
        return NextResponse.json({ status: "processing_stale" }, { status: 202 });
      }
      if (existing.processing_status === "failed" && existing.retry_count < 3) {
        // Re-claim failed event
        await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "claimed", claimed_at: new Date().toISOString(), retry_count: existing.retry_count + 1 }).eq("id", existing.id);
      } else if (existing.processing_status === "failed") {
        return NextResponse.json({ status: "already_failed" }, { status: 200 });
      } else {
        // pending -> claim it
        await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "claimed", claimed_at: new Date().toISOString() }).eq("id", existing.id);
      }
    }

    // Lookup intent
    const { data: intent } = await supabaseAdmin.from("payment_intents").select("*").eq("tx_ref", txRef).maybeSingle();
    if (!intent) {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "rejected", rejection_reason: "intent_not_found", processed_at: new Date().toISOString() }).eq("id", eventId);
      return NextResponse.json({ status: "rejected" }, { status: 200 });
    }

    // Late payment: intent expired by time
    if (new Date(intent.expires_at).getTime() < Date.now() && intent.status === "pending") {
      await supabaseAdmin.from("payment_intents").update({ status: "late_payment" }).eq("tx_ref", txRef);
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "processed", processed_at: new Date().toISOString() }).eq("id", eventId);
      return NextResponse.json({ status: "late_payment" }, { status: 200 });
    }
    if (intent.status !== "pending") {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "processed", processed_at: new Date().toISOString() }).eq("id", eventId);
      return NextResponse.json({ status: "already_processed" }, { status: 200 });
    }

    // Verify by ID (primary)
    const verified = await flwVerifyById(txId);
    if (!verified) {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "failed" }).eq("id", eventId);
      return NextResponse.json({ error: "Verify failed" }, { status: 500 });
    }
    if (verified.status !== "successful" || verified.tx_ref !== txRef) {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "rejected", rejection_reason: "verify_mismatch", processed_at: new Date().toISOString() }).eq("id", eventId);
      return NextResponse.json({ status: "rejected" }, { status: 200 });
    }

    // Fulfill via RPC — RPC checks currency, exact amount, transaction-ID uniqueness
    const { data: fulfill, error: fulfillErr } = await supabaseAdmin.rpc("fulfill_verified_payment", {
      p_tx_ref: txRef,
      p_flw_transaction_id: String(verified.id),
      p_paid_amount: Number(verified.amount),
      p_paid_currency: String(verified.currency),
    });
    if (fulfillErr) {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "failed" }).eq("id", eventId);
      return NextResponse.json({ error: "Fulfill failed" }, { status: 500 });
    }
    if (fulfill === "fraud_flagged") {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "rejected", rejection_reason: "fraud_flagged", processed_at: new Date().toISOString() }).eq("id", eventId);
      return NextResponse.json({ status: "fraud_flagged" }, { status: 200 });
    }
    if (fulfill !== "completed") {
      if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "failed" }).eq("id", eventId);
      return NextResponse.json({ error: "Fulfill pending" }, { status: 500 });
    }

    if (eventId) await supabaseAdmin.from("flutterwave_webhook_events").update({ processing_status: "processed", processed_at: new Date().toISOString() }).eq("id", eventId);
    return NextResponse.json({ status: "processed" }, { status: 200 });
  } catch (e) {
    console.error("Webhook failed", e);
    return NextResponse.json({ error: "Webhook failed" }, { status: 500 });
  }
}
