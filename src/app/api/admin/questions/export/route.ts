import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";

export async function GET() {
  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();
  const admin = createAdminSupabaseClient();
  if (!admin) return adminNotFoundResponse();
  const { data, error } = await admin.from("questions").select("*").order("created_at",{ascending:false});
  if (error) return adminNotFoundResponse();
  await admin.from("admin_audit_log").insert({admin_email:adminUser.email ?? "",action:"question_json_export",target_type:"question_export",target_id:"all"});
  const body = JSON.stringify(data ?? [], null, 2);
  return new NextResponse(body,{status:200,headers:{"Content-Type":"application/json","Content-Disposition":"attachment; filename=questions-export.json","Cache-Control":"no-store"}});
}
