import { notFound } from "next/navigation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { QuestionEditorForm } from "@/components/admin/QuestionEditorForm";

export const dynamic = "force-dynamic";

export default async function AdminQuestionEditor({ params }: { params: Promise<{questionId:string}> }) {
  const { questionId } = await params;
  const admin = createAdminSupabaseClient();
  if (!admin) notFound();
  const { data } = await admin.from("questions").select("*").eq("id", questionId).maybeSingle();
  if (!data) notFound();

  return <div className="space-y-5"><div><p className="font-mono text-xs text-sky-400">ADMIN EDITOR</p><h1 className="text-2xl font-semibold">{String(data.id)}</h1></div>
    <QuestionEditorForm data={{id:String(data.id),title:String(data.title ?? ""),promptText:String(data.prompt_text),cefrLevel:String(data.cefr_level),audioObjectKey:String(data.audio_object_key ?? ""),correctOptionId:String(data.correct_option_id),transcriptFr:String(data.transcript_fr ?? ""),explanationEn:String(data.explanation_en),status:String(data.status),version:Number(data.version ?? 1),passageText:String(data.passage_text ?? ""),isDuplicate:Boolean(data.is_duplicate),canonicalQuestionId:String(data.canonical_question_id ?? "")}} />
  </div>;
}
