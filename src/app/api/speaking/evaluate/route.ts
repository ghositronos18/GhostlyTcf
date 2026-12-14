// src/app/api/speaking/evaluate/route.ts
// Task D v1.5.5 + v1.5.6 — client-generated attempt_id, consume BEFORE Gemini, restore on failure
// Env: GEMINI_API_KEY (never paste). Audio discarded immediately after Gemini call, never stored.

import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const ALLOWED_TASK = ["Tâche 1", "Tâche 2", "Tâche 3"];
const ALLOWED_MIME = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg"];
const ALLOWED_CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

function isValidUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) return NextResponse.json({ error: "AI not configured" }, { status: 500 });
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const form = await req.formData();
    const attemptId = String(form.get("attemptId") || "");
    const taskType = String(form.get("taskType") || "");
    const promptText = String(form.get("promptText") || "");
    const audioFile = form.get("audioFile") as File | null;

    // v1.5.6 Fix 5: client-generated attempt_id required
    if (!attemptId || !isValidUuid(attemptId)) return NextResponse.json({ error: "Valid attemptId (UUID v4) required from client" }, { status: 400 });
    if (!ALLOWED_TASK.includes(taskType)) return NextResponse.json({ error: "Invalid taskType" }, { status: 400 });
    if (!promptText || promptText.length > 2000) return NextResponse.json({ error: "promptText required, <=2000 chars" }, { status: 400 });
    if (!audioFile) return NextResponse.json({ error: "audioFile required" }, { status: 400 });
    if (!ALLOWED_MIME.includes(audioFile.type)) return NextResponse.json({ error: "Unsupported audio type" }, { status: 400 });
    if (audioFile.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: "Audio too large (max 8 MB)" }, { status: 400 });

    // Consume BEFORE Gemini (RPC handles existing attempt, 202, 409, no_credits)
    const { data: consume, error: consumeErr } = await supabaseAdmin.rpc("consume_speaking_credit", {
      p_user_id: user.id,
      p_attempt_id: attemptId,
      p_task_type: taskType,
      p_prompt_text: promptText,
      p_audio_size: audioFile.size,
    });
    if (consumeErr) {
      console.error("Consume failed", consumeErr);
      return NextResponse.json({ error: "Could not reserve credit" }, { status: 500 });
    }
    if (consume?.status === "no_credits") return NextResponse.json({ error: "No speaking credits", code: "no_credits" }, { status: 402 });
    if (consume?.status === "processing") return NextResponse.json({ status: "processing", attempt_id: attemptId }, { status: 202 });
    if (consume?.status === "mismatch") return NextResponse.json({ error: "attemptId already used with different task/prompt. Use a new attemptId." }, { status: 409 });
    if (consume?.status === "failed") return NextResponse.json({ error: "Attempt already failed. Use a new attemptId." }, { status: 409 });
    if (consume?.status === "already_completed") {
      return NextResponse.json({ feedback: { estimated_cefr: consume.estimated_cefr, fluency_score: consume.fluency_score, grammar_feedback: consume.grammar_feedback, vocabulary_feedback: consume.vocabulary_feedback, task_relevance: consume.task_relevance, key_improvements: consume.key_improvements }, attempt_id: attemptId, fromCache: true });
    }
    if (!["ok", "resume"].includes(consume?.status)) return NextResponse.json({ error: "Could not reserve credit" }, { status: 500 });

    // Gemini
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    type SpeakingFeedback = {
      estimated_cefr: "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
      fluency_score: number;
      grammar_feedback: string;
      vocabulary_feedback: string;
      task_relevance: string;
      key_improvements: string;
    };
    let feedback: SpeakingFeedback | null = null;
    try {
      const arrayBuffer = await audioFile.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString("base64");
      const prompt = `You are an official TCF Canada Speaking evaluator. Educational estimate only, not official certification.\nTask: ${taskType}\nPrompt: ${promptText}\nEvaluate the audio. Return JSON only: { estimated_cefr, fluency_score (0-20), grammar_feedback, vocabulary_feedback, task_relevance, key_improvements }`;
      const resp = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: audioFile.type, data: base64 } }] }],
        config: { responseMimeType: "application/json" },
      });
      const text = resp.text || "{}";
      feedback = JSON.parse(text) as SpeakingFeedback;
    } catch (e) {
      console.error("Gemini failed", e);
      // Restore (idempotent, completed-guarded in RPC)
      await supabaseAdmin.rpc("restore_evaluation_credit", { p_user_id: user.id, p_attempt_id: attemptId });
      return NextResponse.json({ error: "Evaluation failed. Credit restored.", attempt_id: attemptId }, { status: 500 });
    }

    // Validate output (v1.5.5 §9)
    const valid = feedback && ALLOWED_CEFR.includes(feedback.estimated_cefr) && Number.isInteger(feedback.fluency_score) && feedback.fluency_score >= 0 && feedback.fluency_score <= 20
      && typeof feedback.grammar_feedback === "string" && feedback.grammar_feedback.length > 0 && feedback.grammar_feedback.length <= 2000
      && typeof feedback.vocabulary_feedback === "string" && feedback.vocabulary_feedback.length <= 2000
      && typeof feedback.task_relevance === "string" && feedback.task_relevance.length <= 2000
      && typeof feedback.key_improvements === "string" && feedback.key_improvements.length <= 2000;
    if (!valid) {
      await supabaseAdmin.rpc("restore_evaluation_credit", { p_user_id: user.id, p_attempt_id: attemptId });
      return NextResponse.json({ error: "Evaluation failed. Credit restored.", attempt_id: attemptId }, { status: 500 });
    }

    // Persist attempt (if persist fails, restore)
    const { error: persistErr } = await supabaseAdmin.from("speaking_attempts").update({
      status: "completed", estimated_cefr: feedback.estimated_cefr, fluency_score: feedback.fluency_score,
      grammar_feedback: feedback.grammar_feedback, vocabulary_feedback: feedback.vocabulary_feedback,
      task_relevance: feedback.task_relevance, key_improvements: feedback.key_improvements, completed_at: new Date().toISOString(),
    }).eq("attempt_id", attemptId).eq("user_id", user.id).eq("status", "pending");
    if (persistErr) {
      console.error("Persist failed", persistErr);
      await supabaseAdmin.rpc("restore_evaluation_credit", { p_user_id: user.id, p_attempt_id: attemptId });
      return NextResponse.json({ error: "Evaluation failed. Credit restored.", attempt_id: attemptId, credit_refund_failed: false }, { status: 500 });
    }

    // Remaining + nextExpiry
    const { data: profile } = await supabaseAdmin.from("profiles").select("speaking_credits_cached").eq("id", user.id).single();
    const { data: batches } = await supabaseAdmin.from("credit_batches").select("expires_at").eq("user_id", user.id).eq("status", "active").order("expires_at", { ascending: true }).limit(1);
    return NextResponse.json({
      feedback, attempt_id: attemptId,
      remainingCredits: profile?.speaking_credits_cached ?? 0,
      expiresAt: batches?.[0]?.expires_at ?? null,
    });
  } catch (e) {
    console.error("Evaluate failed", e);
    return NextResponse.json({ error: "Evaluation failed" }, { status: 500 });
  }
}
