import Link from "next/link";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { QuestionBankTable } from "@/components/admin/QuestionBankTable";

export const dynamic = "force-dynamic";

export default async function AdminQuestionsPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const params = await searchParams;
  const page = Math.max(1, Number(Array.isArray(params.page)?params.page[0]:params.page ?? 1)||1);
  const status = Array.isArray(params.status)?params.status[0]:params.status;
  const exam = Array.isArray(params.exam)?params.exam[0]:params.exam;
  const section = Array.isArray(params.section)?params.section[0]:params.section;
  const search = Array.isArray(params.search)?params.search[0]:params.search;
  const audioMissing = params.audioMissing === "1";
  const admin = createAdminSupabaseClient();
  if (!admin) return <p>Admin database unavailable.</p>;
  let query = admin.from("questions").select("id,title,prompt_text,module,cefr_level,status,exam,audio_object_key,test_id,version", { count:"exact" });
  if (status) query = query.eq("status", status);
  if (exam) query = query.eq("exam", exam);
  if (section) query = query.eq("module", section.toLowerCase());
  if (search) query = query.or(`id.ilike.%${search}%,title.ilike.%${search}%,prompt_text.ilike.%${search}%`);
  if (audioMissing) query = query.is("audio_object_key", null);
  const { data, count, error } = await query.order("created_at", { ascending:false }).range((page-1)*20,page*20-1);
  const pages = Math.max(1, Math.ceil((count ?? 0)/20));

  return <div className="space-y-5">
    <div className="flex items-end justify-between gap-3"><div><p className="font-mono text-xs text-sky-400">CONTENT PIPELINE</p><h1 className="text-2xl font-semibold">Questions</h1></div><div className="flex gap-2"><Link href="/admin/questions/import" className="rounded-lg border px-3 py-2 text-sm">Import JSON</Link><Link href="/admin/questions/new" className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-slate-950">Create</Link></div></div>
    <form className="grid gap-2 sm:grid-cols-5">
      <input name="search" defaultValue={search} placeholder="Title or ID" className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm" />
      <select name="status" defaultValue={status} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any status</option>{["draft","published"].map(v=><option key={v}>{v}</option>)}</select>
      <select name="exam" defaultValue={exam} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any exam</option><option>TCF Canada</option></select>
      <select name="section" defaultValue={section} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any section</option><option value="listening">Listening</option><option value="reading">Reading</option><option value="writing">Writing</option><option value="speaking">Speaking</option></select>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="audioMissing" value="1" defaultChecked={audioMissing}/>No audio</label>
      <button className="rounded-lg border px-3 py-2 text-sm">Apply</button>
    </form>
    {error ? <p className="text-sm text-rose-400">Could not load questions.</p> : null}
    <QuestionBankTable rows={(data ?? []).map((row)=>({id:String(row.id),title:String(row.title ?? row.prompt_text ?? row.id).replace(/\\s+/g," ").trim().slice(0,80)||String(row.id),exam:String(row.exam),section:String(row.module),level:String(row.cefr_level),status:String(row.status),audio:Boolean(row.audio_object_key),version:Number(row.version ?? 1)}))}/>
    <div className="flex justify-between text-xs"><Link href={`/admin/questions?page=${Math.max(1,page-1)}`} className="rounded border px-3 py-2">Previous</Link><span>Page {page} / {pages}</span><Link href={`/admin/questions?page=${Math.min(pages,page+1)}`} className="rounded border px-3 py-2">Next</Link></div>
  </div>;
}
