"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  RefreshCw,
  ShoppingCart,
  Square,
  Upload,
} from "lucide-react";
import type { PublicSpeakingPrompt } from "@/lib/content/public";
import type { CatalogProduct } from "@/lib/payments-catalog";
import { DashboardBillingSection } from "@/components/payments/DashboardBillingSection";

interface SpeakingFeedback {
  estimated_cefr: string;
  fluency_score: number;
  grammar_feedback: string;
  vocabulary_feedback: string;
  task_relevance: string;
  key_improvements: string;
}

interface SpeakingEvaluatorProps {
  prompts: PublicSpeakingPrompt[];
  initialCredits: number;
  initialNextExpiry: string | null;
  hasUniqueBank: boolean;
  products: readonly CatalogProduct[];
}

const ALLOWED_MIME = [
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
];

function taskLabel(tache: 1 | 2 | 3): "Tâche 1" | "Tâche 2" | "Tâche 3" {
  if (tache === 1) return "Tâche 1";
  if (tache === 2) return "Tâche 2";
  return "Tâche 3";
}

function generateUuidV4(): string {
  return crypto.randomUUID();
}

export function SpeakingEvaluator({
  prompts,
  initialCredits,
  initialNextExpiry,
  hasUniqueBank,
  products,
}: SpeakingEvaluatorProps) {
  const router = useRouter();
  const checkoutRef = useRef<HTMLDivElement | null>(null);

  const [selectedPromptId, setSelectedPromptId] = useState<string>(
    prompts[0]?.id ?? "",
  );
  const selectedPrompt =
    prompts.find((p) => p.id === selectedPromptId) ?? prompts[0] ?? null;

  const [taskType, setTaskType] = useState<"Tâche 1" | "Tâche 2" | "Tâche 3">(
    selectedPrompt ? taskLabel(selectedPrompt.tache) : "Tâche 1",
  );
  const [promptText, setPromptText] = useState<string>(
    selectedPrompt?.instructionsFr ?? "",
  );

  const [creditsOverride, setCreditsOverride] = useState<number | null>(null);
  const [nextExpiryOverride, setNextExpiryOverride] = useState<
    string | null | undefined
  >(undefined);
  const credits = creditsOverride ?? initialCredits;
  const nextExpiry =
    nextExpiryOverride !== undefined ? nextExpiryOverride : initialNextExpiry;
  const [attemptId, setAttemptId] = useState<string>(() => generateUuidV4());

  const [recording, setRecording] = useState(false);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [processingWaitSec, setProcessingWaitSec] = useState<number | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsCredits, setNeedsCredits] = useState(false);
  const [feedback, setFeedback] = useState<SpeakingFeedback | null>(null);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setRecordedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const handleSelectPrompt = (id: string) => {
    setSelectedPromptId(id);
    const next = prompts.find((p) => p.id === id);
    if (next) {
      setTaskType(taskLabel(next.tache));
      setPromptText(next.instructionsFr);
    }
    setFeedback(null);
    setErrorMsg(null);
    setAttemptId(generateUuidV4());
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType.split(";")[0] || "audio/webm";
        const normalizedMime = ALLOWED_MIME.includes(mimeType)
          ? mimeType
          : "audio/webm";
        const blob = new Blob(chunksRef.current, { type: normalizedMime });
        const ext = normalizedMime.split("/")[1] || "webm";
        const file = new File([blob], `speaking-${attemptId}.${ext}`, {
          type: normalizedMime,
        });
        setAudioFile(file);
        setRecording(false);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecordedSeconds(0);
      setRecording(true);
    } catch {
      setErrorMsg(
        "Microphone access denied or unavailable. You can also upload an audio file.",
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (!ALLOWED_MIME.includes(file.type)) {
      setErrorMsg(
        "Unsupported audio type. Use audio/webm, audio/mp4, audio/mpeg, audio/wav, or audio/ogg.",
      );
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg("Audio file must be 8 MB or smaller.");
      return;
    }
    setAudioFile(file);
  };

  const submitEvaluation = useCallback(
    async (idToUse: string) => {
      if (!audioFile) {
        setErrorMsg("Record or upload audio before submitting.");
        return;
      }
      if (!promptText.trim() || promptText.length > 2000) {
        setErrorMsg("Prompt text is required (max 2000 characters).");
        return;
      }

      setSubmitting(true);
      setErrorMsg(null);
      setNeedsCredits(false);

      try {
        const form = new FormData();
        form.append("attemptId", idToUse);
        form.append("taskType", taskType);
        form.append("promptText", promptText);
        form.append("audioFile", audioFile);

        const res = await fetch("/api/speaking/evaluate", {
          method: "POST",
          body: form,
        });

        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          code?: string;
          error?: string;
          attempt_id?: string;
          feedback?: SpeakingFeedback;
          remainingCredits?: number;
          expiresAt?: string | null;
        };

        if (res.status === 202 || data.status === "processing") {
          // 45s processing guard: keep the SAME attemptId and wait 45s before retry
          setProcessingWaitSec(45);
          return;
        }

        if (res.status === 402 || data.code === "no_credits") {
          setNeedsCredits(true);
          setErrorMsg(
            "You have no active AI Speaking credits. Purchase a credit pack below to evaluate.",
          );
          return;
        }

        if (res.status === 409) {
          // Mismatch or failed attempt: generate a fresh client UUID v4
          const nextId = generateUuidV4();
          setAttemptId(nextId);
          setErrorMsg(
            data.error ||
              "Attempt ID conflict. A new attempt ID has been generated — submit again.",
          );
          return;
        }

        if (!res.ok) {
          // Evaluation failed (credit restored if consumed); generate new attemptId
          setAttemptId(generateUuidV4());
          setErrorMsg(data.error || "Evaluation failed.");
          router.refresh();
          return;
        }

        if (data.feedback) {
          setFeedback(data.feedback);
          if (typeof data.remainingCredits === "number") {
            setCreditsOverride(data.remainingCredits);
          }
          if (data.expiresAt !== undefined) {
            setNextExpiryOverride(data.expiresAt);
          }
          setAttemptId(generateUuidV4());
          router.refresh();
        }
      } catch {
        setErrorMsg(
          "Network error during evaluation. You can retry with the same attempt ID.",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [audioFile, promptText, router, taskType],
  );

  const isWaitingProcessing = processingWaitSec !== null;

  // 45-second countdown & auto-retry on 202 processing
  useEffect(() => {
    if (!isWaitingProcessing) return;
    const timer = window.setInterval(() => {
      setProcessingWaitSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.setTimeout(() => {
            void submitEvaluation(attemptId);
          }, 0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isWaitingProcessing, attemptId, submitEvaluation]);

  const scrollToCheckout = () => {
    checkoutRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="space-y-8">
      {/* Credit & Unique Bank Status Tiles */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
            AI Speaking Credits
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-amber-400">
            {credits}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Credits expire 12 months after purchase. New packs add a new batch
            and do not extend existing credits.
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
            Next Batch Expiry
          </p>
          <p className="mt-1.5 text-lg font-semibold">
            {nextExpiry
              ? new Date(nextExpiry).toLocaleDateString()
              : "No active batch"}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Oldest-expiring active batch is consumed first (FIFO).
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]">
            Unique Bank Access
          </p>
          <p className="mt-1.5 text-lg font-semibold text-emerald-400">
            {hasUniqueBank ? "Unlocked" : "Locked"}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Lifetime, once unlocked.
          </p>
        </div>
      </div>

      {/* Simulator & Evaluator */}
      <section className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
              AI Speaking Simulator
            </p>
            <h2 className="mt-1 text-xl font-semibold">
              Record or Upload Response
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            Attempt ID: {attemptId}
          </span>
        </div>

        {/* Prompt Picker */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="speaking-prompt-select"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Sample Prompt
            </label>
            <select
              id="speaking-prompt-select"
              value={selectedPromptId}
              onChange={(e) => handleSelectPrompt(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              {prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  Tâche {p.tache} — {p.titleFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="speaking-task-type"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Task Type
            </label>
            <select
              id="speaking-task-type"
              value={taskType}
              onChange={(e) =>
                setTaskType(
                  e.target.value as "Tâche 1" | "Tâche 2" | "Tâche 3",
                )
              }
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="Tâche 1">Tâche 1</option>
              <option value="Tâche 2">Tâche 2</option>
              <option value="Tâche 3">Tâche 3</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="speaking-prompt-text"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Prompt Text (sent for evaluation, max 2000 chars)
          </label>
          <textarea
            id="speaking-prompt-text"
            rows={3}
            maxLength={2000}
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          {selectedPrompt?.instructionsEn ? (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              EN: {selectedPrompt.instructionsEn}
            </p>
          ) : null}
        </div>

        {/* Audio Recorder + Upload */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              <Mic className="h-4 w-4" />
              Start Recording
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-400"
            >
              <Square className="h-4 w-4" />
              Stop ({recordedSeconds}s)
            </button>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium hover:border-sky-500/40">
            <Upload className="h-4 w-4" />
            <span>Upload Audio (max 8 MB)</span>
            <input
              type="file"
              accept="audio/webm,audio/mp4,audio/mpeg,audio/wav,audio/ogg"
              onChange={handleFilePick}
              className="hidden"
            />
          </label>

          {audioFile ? (
            <span className="font-mono text-xs text-emerald-400">
              Ready: {audioFile.name} ({Math.round(audioFile.size / 1024)} KB)
            </span>
          ) : null}
        </div>

        {processingWaitSec !== null ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <span>
                Evaluation is still processing (202). Auto-retrying with same
                attempt ID in {processingWaitSec}s…
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setProcessingWaitSec(null);
                void submitEvaluation(attemptId);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 font-semibold text-slate-950"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry now
            </button>
          </div>
        ) : null}

        {errorMsg ? (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
            {needsCredits ? (
              <button
                type="button"
                onClick={scrollToCheckout}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Buy Credits
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Audio is discarded immediately after Gemini evaluation and is not
            stored by GhostlyTCF. Educational estimate only, not official
            certification.
          </p>
          <button
            type="button"
            disabled={submitting || recording || !audioFile || processingWaitSec !== null}
            onClick={() => void submitEvaluation(attemptId)}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Evaluate Speaking (1 Credit)
          </button>
        </div>
      </section>

      {/* Feedback Panel */}
      {feedback ? (
        <section className="space-y-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <h3 className="text-lg font-semibold">AI Speaking Feedback</h3>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="rounded-lg bg-sky-500/15 px-2.5 py-1 text-sky-300">
                CEFR: {feedback.estimated_cefr}
              </span>
              <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-300">
                Fluency: {feedback.fluency_score} / 20
              </span>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FeedbackCard title="Grammar" body={feedback.grammar_feedback} />
            <FeedbackCard
              title="Vocabulary"
              body={feedback.vocabulary_feedback}
            />
            <FeedbackCard
              title="Task Relevance"
              body={feedback.task_relevance}
            />
            <FeedbackCard
              title="Key Improvements"
              body={feedback.key_improvements}
            />
          </div>
        </section>
      ) : null}

      {/* Buy Credits Checkout Section */}
      <div ref={checkoutRef}>
        <DashboardBillingSection
          products={products}
          hasUniqueBank={hasUniqueBank}
          defaultProductId="ai_token_pack_5"
        />
      </div>
    </div>
  );
}

function FeedbackCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
        {title}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
        {body}
      </p>
    </div>
  );
}
