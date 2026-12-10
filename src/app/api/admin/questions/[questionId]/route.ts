import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

export async function PATCH(request: Request, { params }: { params: Promise<{questionId:string}> }) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const user = await requireAdminApi(); if (!user) return adminNotFoundResponse();
  const body=await readJsonBody(request,200_000); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; const {questionId}=await params;
  const allowed=["prompt_text","options_json","correct_option_id","transcript_fr","translation_en","key_sentence","explanation_en","distractor_explanations","vocabulary_json","audio_object_key","cefr_level","exam","status","passage_text"];
  const patch=Object.fromEntries(Object.entries(v).filter(([key])=>allowed.includes(key)));
  if(patch.correct_option_id === "")return jsonError(400,"invalid_request","Answer key is required.");
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {error}=await admin.from("questions").update(patch).eq("id",questionId); if(error)return jsonError(400,"question_update_failed","Question could not be updated.");
  await admin.from("admin_audit_log").insert({admin_email:user.email??"",action:"question_edit",target_type:"question",target_id:questionId});
  return jsonOk({questionId});
}

export async function POST(request: Request, { params }: { params: Promise<{questionId:string}> }) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const user=await requireAdminApi(); if(!user)return adminNotFoundResponse();
  const {questionId}=await params; const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {data,error}=await admin.from("questions").select("*").eq("id",questionId).maybeSingle(); if(error||!data)return jsonError(404,"question_not_found","Question not found.");
  const duplicate={...data,id:`${questionId}-copy-${Date.now().toString(36)}`,status:"draft",is_duplicate:false,canonical_question_id:null};
  const {error:insertError}=await admin.from("questions").insert(duplicate); if(insertError)return jsonError(400,"question_duplicate_failed","Question could not be duplicated.");
  await admin.from("admin_audit_log").insert({admin_email:user.email??"",action:"question_duplicate",target_type:"question",target_id:duplicate.id});
  return jsonOk({id:duplicate.id,status:"draft"},201);
}

export async function DELETE(request: Request, { params }: { params: Promise<{questionId:string}> }) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const user=await requireAdminApi(); if(!user)return adminNotFoundResponse();
  const body=await readJsonBody(request); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; if(v.confirm!=="DELETE")return jsonError(400,"invalid_request","Type DELETE to archive the question.");
  const {questionId}=await params; const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {error}=await admin.from("questions").update({status:"archived"}).eq("id",questionId); if(error)return jsonError(400,"question_archive_failed","Question could not be archived.");
  await admin.from("admin_audit_log").insert({admin_email:user.email??"",action:"question_archive",target_type:"question",target_id:questionId});
  return jsonOk({questionId,status:"archived"});
}
