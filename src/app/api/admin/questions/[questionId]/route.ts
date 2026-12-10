import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

export async function PATCH(request: Request, { params }: { params: Promise<{questionId:string}> }) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const user = await requireAdminApi(); if (!user) return adminNotFoundResponse();
  const body=await readJsonBody(request,200_000); if(!body.ok)return body.response;
  const v=body.value as Record<string,unknown>; const {questionId}=await params;
  const expectedVersion=typeof v.expectedVersion=== "number"?v.expectedVersion:null;
  if(!expectedVersion||expectedVersion<1)return jsonError(400,"invalid_request","Expected version is required.");
  const allowed=["title","prompt_text","options_json","correct_option_id","transcript_fr","translation_en","key_sentence","explanation_en","distractor_explanations","vocabulary_json","audio_object_key","cefr_level","exam","passage_text","is_duplicate","canonical_question_id"];
  const patch=Object.fromEntries(Object.entries(v).filter(([key])=>allowed.includes(key)));
  if(patch.correct_option_id === "")return jsonError(400,"invalid_request","Answer key is required.");
  if(patch.is_duplicate===true){
    const canonical=typeof patch.canonical_question_id=== "string"?patch.canonical_question_id:null;
    if(!canonical||canonical===questionId)return jsonError(400,"invalid_request","A duplicate must reference a valid canonical question and cannot reference itself.");
  }
  const admin=createAdminSupabaseClient(); if(!admin)return jsonError(503,"storage_error","Admin database unavailable.");
  const {data,error}=await admin.rpc("admin_edit_question",{p_question_id:questionId,p_expected_version:expectedVersion,p_admin_email:user.email??"",p_patch:patch});
  if(error)return jsonError(503,"storage_error","Could not update question.");
  const result=data as Record<string,unknown>; if(result.status=== "stale")return jsonError(409,"content_changed",String(result.reason));
  if(result.status=== "revision_required")return jsonError(409,"revision_required",String(result.reason));
  if(result.status=== "validation_failure")return jsonError(422,"validation_failure",String(result.reason));
  if(result.status=== "not_found")return jsonError(404,"question_not_found","Question not found.");
  if(result.status!== "success")return jsonError(503,"storage_error",String(result.reason ?? "Could not update question."));
  return jsonOk({questionId,version:result.version});
}
