import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin,jsonOk,jsonError,readJsonBody } from "@/lib/api/http";

export async function POST(request:Request,{params}:{params:Promise<{flagId:string}>}) {
  if(!isSameOrigin(request))return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const u=await requireAdminApi(); if(!u)return adminNotFoundResponse();
  const body=await readJsonBody(request); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; if(v.status!=="resolved"&&v.status!=="dismissed")return jsonError(400,"invalid_request","Status must be resolved or dismissed.");
  const reason=typeof v.reason==="string"?v.reason.slice(0,500):null;
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {flagId}=await params;
  const {error}=await admin.from("question_flags").update({status:v.status,resolution_reason:reason,resolved_by:u.email??null,resolved_at:new Date().toISOString()}).eq("id",flagId);
  if(error)return jsonError(400,"flag_update_failed","Flag could not be updated.");
  await admin.from("admin_audit_log").insert({admin_email:u.email??"",action:`flag_${v.status}`,target_type:"flag",target_id:flagId});
  return jsonOk({flagId,status:v.status});
}
