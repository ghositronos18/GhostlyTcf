import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

function optionalString(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const user = await requireAdminApi();
  if (!user) return adminNotFoundResponse();
  const body = await readJsonBody(request, 200_000);
  if (!body.ok) return body.response;
  const v = body.value as Record<string, unknown>;
  const required = ["id","test_id","content_version","module","question_number","cefr_level","prompt_text","options_json","correct_option_id","explanation_en"];
  if (required.some((key) => v[key] === undefined || v[key] === null)) return jsonError(400,"invalid_request","Required question fields are missing.");
  if (!Array.isArray(v.options_json) || v.options_json.length < 2) return jsonError(400,"invalid_request","At least two choices are required.");
  if (!v.correct_option_id) return jsonError(400,"invalid_request","Answer key is required.");
  if(v.exam!==undefined&&v.exam!=="TCF Canada")return jsonError(400,"invalid_request","Only TCF Canada is supported.");
  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503,"storage_error","Admin database unavailable.");
  const record = {
    id:String(v.id), test_id:String(v.test_id), content_version:String(v.content_version),
    module:String(v.module), question_number:String(v.question_number), cefr_level:String(v.cefr_level),
    prompt_text:String(v.prompt_text), options_json:v.options_json, correct_option_id:String(v.correct_option_id),
    explanation_en:String(v.explanation_en), exam:v.exam ?? "TCF Canada", status:"draft",
    title:optionalString(v.title),
    audio_object_key:typeof v.audio_object_key === "string" ? v.audio_object_key : null,
    passage_text:typeof v.passage_text === "string" ? v.passage_text : null,
    transcript_fr:typeof v.transcript_fr === "string" ? v.transcript_fr : null,
    translation_en:typeof v.translation_en === "string" ? v.translation_en : null,
    key_sentence:typeof v.key_sentence === "string" ? v.key_sentence : null,
    distractor_explanations:v.distractor_explanations ?? null,
    vocabulary_json:v.vocabulary_json ?? null,
    is_duplicate:v.is_duplicate === true ? "true" : v.is_duplicate === false ? "false" : null,
    canonical_question_id:optionalString(v.canonical_question_id),
    duplicate_frequency:v.duplicate_frequency ?? null,
    preview_rank:v.preview_rank ?? null,
  };
  const {data,error}=await admin.rpc("admin_create_question",{p_record:record,p_admin_email:user.email??""});
  if(error)return jsonError(503,"storage_error","Question could not be created.");
  const result=data as Record<string,unknown>;
  if(result.status=== "duplicate_id")return jsonError(409,"duplicate_stable_id",String(result.reason));
  if(result.status=== "conflict")return jsonError(409,"question_number_conflict",String(result.reason));
  if(result.status=== "validation_failure")return jsonError(400,"invalid_request",String(result.reason));
  if(result.status!== "success")return jsonError(503,"storage_error",String(result.reason ?? "Question could not be created."));
  return jsonOk({id:String(v.id),status:"draft",version:Number(result.version ?? 1)},201);
}
