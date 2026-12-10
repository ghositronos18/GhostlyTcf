import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";
export default async function AdminUsersPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const params=await searchParams; const email=Array.isArray(params.email)?params.email[0]:params.email; const id=Array.isArray(params.id)?params.id[0]:params.id; const page=Math.max(1,Number(Array.isArray(params.page)?params.page[0]:params.page)||1);
 const admin=createAdminSupabaseClient(); if(!admin)return <p>Admin database unavailable.</p>;
 let query=admin.from("profiles").select("id,email,blocked_at,created_at",{count:"exact"});
 if(email) query=query.eq("email",email);
 else if(id) query=query.eq("id",id);
 else query=query.eq("id","00000000-0000-0000-0000-000000000000");
 const {data,count}=await query.order("created_at",{ascending:false}).range((page-1)*20,page*20-1);
 return <div className="space-y-5"><div><p className="font-mono text-xs text-sky-400">EXACT LOOKUP</p><h1 className="text-2xl font-semibold">Users</h1></div><form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input name="email" defaultValue={email} placeholder="Exact email" className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"/><input name="id" defaultValue={id} placeholder="Exact user ID" className="rounded-lg border bg-[var(--bg-surface)] px-3 py-2 text-sm"/><button className="rounded-lg border px-3 py-2 text-sm">Search</button></form><div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead><tr className="text-left text-[var(--text-secondary)]"><th className="p-3">Email</th><th className="p-3">User ID</th><th className="p-3">Created</th><th className="p-3">Status</th></tr></thead><tbody>{(data??[]).map(row=><tr key={row.id} className="border-t"><td className="p-3">{row.email}</td><td className="p-3 font-mono text-xs">{row.id}</td><td className="p-3">{new Date(row.created_at).toLocaleString()}</td><td className="p-3">{row.blocked_at?"Blocked":"Active"}</td></tr>)}</tbody></table></div><p className="text-xs text-[var(--text-secondary)]">Results: {count??0}</p></div>;
}
