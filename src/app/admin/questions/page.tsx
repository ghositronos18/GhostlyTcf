import Link from "next/link";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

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
  let query = admin.from("questions").select("id,prompt_text,module,cefr_level,status,exam,audio_object_key,test_id", { count:"exact" });
  if (status) query = query.eq("status", status);
  if (exam) query = query.eq("exam", exam);
  if (section) query = query.eq("module", section.toLowerCase());
  if (search) query = query.or(`id.ilike.%${search}%,prompt_text.ilike.%${search}%`);
  if (audioMissing) query = query.is("audio_object_key", null);
  const { data, count, error } = await query.order("created_at", { ascending:false }).range((page-1)*20,page*20-1);
  const pages = Math.max(1, Math.ceil((count ?? 0)/20));

  return <div className="space-y-5">
    <div className="flex items-end justify-between gap-3"><div><p className="font-mono text-xs text-sky-400">CONTENT PIPELINE</p><h1 className="text-2xl font-semibold">Questions</h1></div></div>
    <form className="grid gap-2 sm:grid-cols-5">
      <input name="search" defaultValue={search} placeholder="Title or ID" className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm" />
      <select name="status" defaultValue={status} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any status</option>{["draft","needs_review","published","archived"].map(v=><option key={v}>{v}</option>)}</select>
      <select name="exam" defaultValue={exam} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any exam</option><option>TCF Canada</option><option>TCF Tout Public</option><option>TEF Canada</option></select>
      <select name="section" defaultValue={section} className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Any section</option><option value="listening">Listening</option><option value="reading">Reading</option><option value="writing">Writing</option><option value="speaking">Speaking</option></select>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="audioMissing" value="1" defaultChecked={audioMissing}/>No audio</label>
      <button className="rounded-lg border px-3 py-2 text-sm">Apply</button>
    </form>
    {error ? <p className="text-sm text-rose-400">Could not load questions.</p> : null}
    <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead><tr className="text-left text-[var(--text-secondary)]"><th className="p-3">ID / title</th><th className="p-3">Exam</th><th className="p-3">Section</th><th className="p-3">Level</th><th className="p-3">Status</th><th className="p-3">Audio</th></tr></thead><tbody>{(data ?? []).map((row)=><tr key={row.id} className="border-t"><td className="p-3"><Link href={`/admin/questions/${encodeURIComponent(row.id)}`} className="font-medium text-sky-400">{String(row.prompt_text).slice(0,80)}</Link><p className="font-mono text-[10px] text-[var(--text-secondary)]">{row.id}</p></td><td className="p-3">{row.exam}</td><td className="p-3">{row.module}</td><td className="p-3">{row.cefr_level}</td><td className="p-3">{row.status}</td><td className="p-3">{row.audio_object_key ? "Yes" : "No"}</td></tr>)}</tbody></table></div>
    <div className="flex justify-between text-xs"><Link href={`/admin/questions?page=${Math.max(1,page-1)}`} className="rounded border px-3 py-2">Previous</Link><span>Page {page} / {pages}</span><Link href={`/admin/questions?page=${Math.min(pages,page+1)}`} className="rounded border px-3 py-2">Next</Link></div>
  </div>;
}
