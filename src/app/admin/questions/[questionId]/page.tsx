import { notFound } from "next/navigation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminQuestionEditor({ params }: { params: Promise<{questionId:string}> }) {
  const { questionId } = await params;
  const admin = createAdminSupabaseClient();
  if (!admin) notFound();
  const { data } = await admin.from("questions").select("*").eq("id", questionId).maybeSingle();
  if (!data) notFound();

  return <div className="space-y-5"><div><p className="font-mono text-xs text-sky-400">ADMIN EDITOR</p><h1 className="text-2xl font-semibold">{String(data.id)}</h1></div>
  <div className="grid gap-5 lg:grid-cols-2">
    <section className="space-y-3 rounded-xl border p-4"><h2 className="text-base font-semibold">Prompt & content</h2><label className="block text-sm">Prompt<textarea defaultValue={data.prompt_text} className="mt-1 min-h-32 w-full rounded-lg border bg-[var(--bg-surface)] p-3" /></label><label className="block text-sm">Level<select defaultValue={data.cefr_level} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2"><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option></select></label><label className="block text-sm">Audio key<input defaultValue={data.audio_object_key ?? ""} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2" /></label>{data.module === "listening" ? <audio controls preload="none" className="w-full" /> : null}</section>
    <section className="space-y-3 rounded-xl border p-4"><h2 className="text-base font-semibold">Admin-only answer data</h2><label className="block text-sm">Answer key<input defaultValue={data.correct_option_id} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2 font-mono" /></label><label className="block text-sm">Transcript<textarea defaultValue={data.transcript_fr ?? ""} className="mt-1 min-h-24 w-full rounded-lg border bg-[var(--bg-surface)] p-3" /></label><label className="block text-sm">Explanation<textarea defaultValue={data.explanation_en} className="mt-1 min-h-24 w-full rounded-lg border bg-[var(--bg-surface)] p-3" /></label><label className="block text-sm">Status<select defaultValue={data.status} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2"><option>draft</option><option>needs_review</option><option>published</option><option>archived</option></select></label></section>
  </div></div>;
}
