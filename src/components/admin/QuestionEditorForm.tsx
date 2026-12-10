"use client";

import { useState } from "react";

export interface AdminQuestionEditorData {
  id:string; title:string; promptText:string; cefrLevel:string; audioObjectKey:string; correctOptionId:string; transcriptFr:string; explanationEn:string; status:string; version:number; passageText:string; isDuplicate:boolean; canonicalQuestionId:string;
}

export function QuestionEditorForm({ data }: { data:AdminQuestionEditorData }) {
  const [title,setTitle]=useState(data.title);
  const [promptText,setPromptText]=useState(data.promptText);
  const [cefrLevel,setCefrLevel]=useState(data.cefrLevel);
  const [audioObjectKey,setAudioObjectKey]=useState(data.audioObjectKey);
  const [correctOptionId,setCorrectOptionId]=useState(data.correctOptionId);
  const [transcriptFr,setTranscriptFr]=useState(data.transcriptFr);
  const [explanationEn,setExplanationEn]=useState(data.explanationEn);
  const [passageText,setPassageText]=useState(data.passageText);
  const [isDuplicate,setIsDuplicate]=useState(data.isDuplicate);
  const [canonicalQuestionId,setCanonicalQuestionId]=useState(data.canonicalQuestionId);
  const [message,setMessage]=useState<string|null>(null);
  const dirty=title!==data.title||promptText!==data.promptText||cefrLevel!==data.cefrLevel||audioObjectKey!==data.audioObjectKey||correctOptionId!==data.correctOptionId||transcriptFr!==data.transcriptFr||explanationEn!==data.explanationEn||passageText!==data.passageText||isDuplicate!==data.isDuplicate||canonicalQuestionId!==data.canonicalQuestionId;

  async function save(){
    setMessage(null);
    const response=await fetch(`/api/admin/questions/${encodeURIComponent(data.id)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({expectedVersion:data.version,title:title.trim()||null,prompt_text:promptText,cefr_level:cefrLevel,audio_object_key:audioObjectKey||null,correct_option_id:correctOptionId,transcript_fr:transcriptFr||null,explanation_en:explanationEn,passage_text:passageText||null,is_duplicate:isDuplicate,canonical_question_id:canonicalQuestionId||null})});
    const body=await response.json().catch(()=>null);
    if(!response.ok){setMessage(body?.error?.message ?? "Could not save changes.");return;}
    setMessage("Changes saved. Reloading to show the saved revision.");window.location.reload();
  }

  return <div className="space-y-5">
    {data.status=== "published"?<p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">This item is Published. Edits are blocked in place. Unpublish it first; items with past attempts must use a new Draft revision.</p>:<p className="text-sm text-[var(--text-secondary)]">Status: {data.status}</p>}
    {dirty?<p className="text-sm text-amber-400">Unsaved changes</p>:null}
    {message?<p role="status" className="rounded-lg border px-3 py-2 text-sm">{message}</p>:null}
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-3 rounded-xl border p-4"><h2 className="text-base font-semibold">Prompt & content</h2><label className="block text-sm">Title<input value={title} onChange={(event)=>setTitle(event.target.value)} placeholder="Short label shown in the bank" className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2"/></label><label className="block text-sm">Prompt<textarea value={promptText} onChange={(event)=>setPromptText(event.target.value)} className="mt-1 min-h-32 w-full rounded-lg border bg-[var(--bg-surface)] p-3"/></label><label className="block text-sm">Passage<textarea value={passageText} onChange={(event)=>setPassageText(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border bg-[var(--bg-surface)] p-3"/></label><label className="block text-sm">Level<select value={cefrLevel} onChange={(event)=>setCefrLevel(event.target.value)} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2"><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option></select></label><label className="block text-sm">Audio key<input value={audioObjectKey} onChange={(event)=>setAudioObjectKey(event.target.value)} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2"/></label></section>
      <section className="space-y-3 rounded-xl border p-4"><h2 className="text-base font-semibold">Admin-only answer data</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isDuplicate} onChange={(event)=>setIsDuplicate(event.target.checked)} />Duplicate question</label><label className="block text-sm">Canonical question ID<input value={canonicalQuestionId} onChange={(event)=>setCanonicalQuestionId(event.target.value)} disabled={!isDuplicate} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2 font-mono disabled:opacity-50" /></label><label className="block text-sm">Answer key<input value={correctOptionId} onChange={(event)=>setCorrectOptionId(event.target.value)} className="mt-1 w-full rounded-lg border bg-[var(--bg-surface)] p-2 font-mono"/></label><label className="block text-sm">Transcript<textarea value={transcriptFr} onChange={(event)=>setTranscriptFr(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border bg-[var(--bg-surface)] p-3"/></label><label className="block text-sm">Explanation<textarea value={explanationEn} onChange={(event)=>setExplanationEn(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border bg-[var(--bg-surface)] p-3"/></label></section>
    </div>
    <button type="button" onClick={()=>void save()} disabled={!dirty||data.status=== "published"} className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">Save changes</button>
  </div>;
}
