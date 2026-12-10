import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin,jsonOk,jsonError,readJsonBody } from "@/lib/api/http";

export async function POST(request:Request,{params}:{params:Promise<{paymentId:string}>}) {
  if(!isSameOrigin(request))return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const u=await requireAdminApi(); if(!u)return adminNotFoundResponse();
  const body=await readJsonBody(request); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; if(v.confirm!=="REFUND")return jsonError(400,"invalid_request","Type REFUND to confirm.");
  if(typeof v.reason!=="string"||v.reason.trim().length<3)return jsonError(400,"invalid_request","Refund reason is required.");
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {paymentId}=await params;
  const {error}=await admin.from("payments").update({status:"refunded",updated_at:new Date().toISOString()}).eq("id",paymentId);
  if(error)return jsonError(400,"refund_failed","Payment could not be refunded.");
  await admin.from("admin_audit_log").insert({admin_email:u.email??"",action:"payment_refund",target_type:"payment",target_id:paymentId});
  return jsonOk({paymentId,status:"refunded"});
}
