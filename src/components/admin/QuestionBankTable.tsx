"use client";

import { useMemo, useState } from "react";

export interface QuestionBankRow {
  id: string;
  title: string;
  exam: string;
  section: string;
  level: string;
  status: string;
  audio: boolean;
  version: number;
}

export function QuestionBankTable({ rows }: { rows: QuestionBankRow[] }) {
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [message,setMessage]=useState<string|null>(null);
  const drafts=useMemo(()=>rows.filter((row)=>row.status=== "draft"),[rows]);
  const selectedRows=drafts.filter((row)=>selected.has(row.id));

  function toggle(id:string){setSelected((current)=>{const next=new Set(current);if(next.has(id))next.delete(id);else if(next.size<50)next.add(id);return next;});}
  async function transition(id:string,status:"draft"|"published",version:number){
    if(status=== "published"&&!window.confirm("Publish this question? It will become visible to users."))return;
    if(status=== "draft"&&!window.confirm("Unpublish this question? It will stop showing for new sessions."))return;
    const response=await fetch(`/api/admin/questions/${encodeURIComponent(id)}/publish`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,expectedVersion:version}),credentials:"same-origin"});
    const body=await response.json().catch(()=>null);
    setMessage(response.ok?`Status updated: ${status}`:(body?.error?.message ?? "Update failed."));
    if(response.ok)window.location.reload();
  }
  async function bulkPublish(){
    if(selectedRows.length===0)return;
    if(selectedRows.length>20){setMessage("Select max 20 to publish at once");return;}
    if(!window.confirm(`Publish ${selectedRows.length} questions?`))return;
    const response=await fetch("/api/admin/questions/bulk-publish",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({items:selectedRows.map((row)=>({id:row.id,expectedVersion:row.version}))})});
    const body=await response.json().catch(()=>null);
    if(!response.ok){setMessage(body?.error?.message ?? "Bulk publish failed.");return;}
    setMessage(`Success: ${body.counts.success}. Validation: ${body.counts.validation}. Other failures: ${body.counts.other}.`);
    if(body.counts.success>0)window.location.reload();
  }

  return <div className="space-y-3">
    {message?<p role="status" className="rounded-lg border px-3 py-2 text-sm">{message}</p>:null}
    {selectedRows.length>0?<div className="flex items-center justify-between rounded-lg border px-3 py-2"><span className="text-sm">{selectedRows.length} selected</span><button type="button" onClick={()=>void bulkPublish()} disabled={selectedRows.length>20} className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Publish selected ({selectedRows.length})</button></div>:null}
    {selectedRows.length>20?<p className="text-sm text-rose-400">Select max 20 to publish at once</p>:null}
    <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead><tr className="text-left text-[var(--text-secondary)]"><th className="p-3"><input aria-label="Select all draft questions on this page" type="checkbox" checked={drafts.length>0&&drafts.every((row)=>selected.has(row.id))} onChange={(event)=>setSelected(event.target.checked?new Set(drafts.slice(0,50).map((row)=>row.id)):new Set())}/></th><th className="p-3">ID / title</th><th className="p-3">Exam</th><th className="p-3">Section</th><th className="p-3">Level</th><th className="p-3">Status</th><th className="p-3">Audio</th><th className="p-3">Action</th></tr></thead><tbody>{rows.map((row)=><tr key={row.id} className="border-t"><td className="p-3">{row.status=== "draft"?<input aria-label={`Select ${row.id}`} type="checkbox" checked={selected.has(row.id)} onChange={()=>toggle(row.id)}/>:null}</td><td className="p-3"><a href={`/admin/questions/${encodeURIComponent(row.id)}`} className="font-medium text-sky-400">{row.title}</a><p className="font-mono text-[10px] text-[var(--text-secondary)]">{row.id}</p></td><td className="p-3">{row.exam}</td><td className="p-3">{row.section}</td><td className="p-3">{row.level}</td><td className="p-3">{row.status}</td><td className="p-3">{row.audio?"Yes":"No"}</td><td className="p-3">{row.status=== "draft"?<button type="button" onClick={()=>void transition(row.id,"published",row.version)} className="rounded-lg border px-3 py-1.5 text-xs">Publish</button>:row.status=== "published"?<button type="button" onClick={()=>void transition(row.id,"draft",row.version)} className="rounded-lg border px-3 py-1.5 text-xs">Unpublish</button>:null}</td></tr>)}</tbody></table></div>
  </div>;
}
