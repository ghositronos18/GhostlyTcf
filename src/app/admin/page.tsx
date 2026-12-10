import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const admin = createAdminSupabaseClient();
  if (!admin) return <p>Admin database unavailable.</p>;

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7*24*60*60*1000).toISOString();
  const [profiles, flags, audit, ai, payments] = await Promise.all([
    admin.from("profiles").select("id", { count:"exact", head:true }).gte("created_at", sevenDaysAgo),
    admin.from("question_flags").select("id", { count:"exact", head:true }).eq("status", "open"),
    admin.from("admin_audit_log").select("id,admin_email,action,target_type,target_id,created_at").order("created_at",{ascending:false}).limit(20),
    admin.from("ai_usage_summaries").select("estimated_cost,status").gte("created_at", sevenDaysAgo),
    admin.from("payments").select("amount,status,created_at").eq("status","succeeded").gte("created_at", new Date(now.setHours(0,0,0,0)).toISOString()),
  ]);

  const aiRows = ai.data ?? [];
  const aiSpend = aiRows.reduce((sum,row) => sum + Number(row.estimated_cost ?? 0), 0);
  const aiErrors = aiRows.filter((row) => row.status !== "ok").length;
  const revenue = (payments.data ?? []).reduce((sum,row) => sum + Number(row.amount ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-mono text-xs text-sky-400">ADMIN · DAILY HEALTH</p>
          <h1 className="text-2xl font-semibold">Overview</h1>
        </div>
        <form><button type="submit" className="rounded-lg border px-3 py-2 text-sm">Refresh</button></form>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Active users (7d)" value={String(profiles.count ?? 0)} />
        <Tile label="Guest conversions (7d)" value="—" />
        <Tile label="Today's revenue" value={`${revenue.toLocaleString()} XAF`} />
        <Tile label="AI spend (7d)" value={`${aiSpend.toFixed(4)} USD`} />
      </div>
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">{aiErrors} AI errors (24h) · {flags.count ?? 0} open flagged questions</div>
      <section>
        <h2 className="mb-3 text-base font-semibold">Recent activity</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[var(--text-secondary)]"><th className="p-3">Time</th><th className="p-3">Admin</th><th className="p-3">Action</th><th className="p-3">Target</th></tr></thead>
            <tbody>{(audit.data ?? []).map((row) => <tr key={row.id} className="border-t"><td className="p-3 font-mono text-xs">{new Date(row.created_at).toLocaleString()}</td><td className="p-3">{row.admin_email}</td><td className="p-3">{row.action}</td><td className="p-3 font-mono text-xs">{row.target_type}:{row.target_id}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-xs text-[var(--text-secondary)]">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>;
}
