import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin,jsonOk,jsonError,readJsonBody } from "@/lib/api/http";

export async function POST(request:Request,{params}:{params:Promise<{userId:string}>}) {
  if(!isSameOrigin(request))return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const u=await requireAdminApi(); if(!u)return adminNotFoundResponse();
  const body=await readJsonBody(request); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; if(v.confirm!=="DELETE")return jsonError(400,"invalid_request","Type DELETE to confirm test-user deletion.");
  const {userId}=await params;
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {error}=await admin.auth.admin.deleteUser(userId); if(error)return jsonError(400,"test_user_delete_failed","Test account could not be deleted.");
  await admin.from("admin_audit_log").insert({admin_email:u.email??"",action:"test_user_delete",target_type:"user",target_id:userId});
  return jsonOk({userId,deleted:true});
}
