import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { jsonOk, jsonError } from "@/lib/api/http";

export const dynamic="force-dynamic";

export async function GET(_request:Request,{params}:{params:Promise<{questionId:string}>}){
  const user=await requireAdminApi(); if(!user)return adminNotFoundResponse();
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {questionId}=await params;
  const {data,error}=await admin.from("questions").select("*").eq("id",questionId).maybeSingle();
  if(error||!data)return adminNotFoundResponse();
  return jsonOk({question:data,audioStatus:data.audio_object_key?"available":"missing"});
}
