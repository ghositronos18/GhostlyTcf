import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin,jsonOk,jsonError,readJsonBody } from "@/lib/api/http";

export async function POST(request:Request,{params}:{params:Promise<{userId:string}>}) {
  if(!isSameOrigin(request))return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const u=await requireAdminApi(); if(!u)return adminNotFoundResponse();
  const body=await readJsonBody(request); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; const action=v.action;
  if(!["grant","extend","reset_limits","block","unblock"].includes(String(action)))return jsonError(400,"invalid_request","Unknown user control action.");
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {userId}=await params;
  if(action=== "block"||action=== "unblock"){
    const {error}=await admin.from("profiles").update({blocked_at:action=== "block"?new Date().toISOString():null}).eq("id",userId); if(error)return jsonError(400,"user_control_failed","Could not update user.");
  } else if(action=== "grant"||action=== "extend"){
    const credits=typeof v.credits=== "number"?Math.max(0,Math.trunc(v.credits)):0;
    const {error}=await admin.from("ai_credit_balances").upsert({user_id:userId,balance:credits,updated_at:new Date().toISOString()},{onConflict:"user_id"}); if(error)return jsonError(400,"user_control_failed","Could not update credits.");
  } else if(action=== "reset_limits"){
    const {error}=await admin.from("ai_credit_balances").upsert({user_id:userId,balance:0,updated_at:new Date().toISOString()},{onConflict:"user_id"}); if(error)return jsonError(400,"user_control_failed","Could not reset limits.");
  }
  await admin.from("admin_audit_log").insert({admin_email:u.email??"",action:`user_${action}`,target_type:"user",target_id:userId});
  return jsonOk({userId,action});
}
