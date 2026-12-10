import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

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
  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503,"storage_error","Admin database unavailable.");
  const row = {
    id:String(v.id), test_id:String(v.test_id), content_version:String(v.content_version),
    module:String(v.module), question_number:Number(v.question_number), cefr_level:String(v.cefr_level),
    prompt_text:String(v.prompt_text), options_json:v.options_json, correct_option_id:String(v.correct_option_id),
    explanation_en:String(v.explanation_en), exam:v.exam ?? "TCF Canada", status:"draft",
    audio_object_key:typeof v.audio_object_key === "string" ? v.audio_object_key : null,
    passage_text:typeof v.passage_text === "string" ? v.passage_text : null,
    transcript_fr:typeof v.transcript_fr === "string" ? v.transcript_fr : null,
  };
  const { error } = await admin.from("questions").insert(row);
  if (error) return jsonError(400,"question_create_failed","Question could not be created.");
  await admin.from("admin_audit_log").insert({admin_email:user.email ?? "",action:"question_create",target_type:"question",target_id:String(v.id)});
  return jsonOk({id:String(v.id),status:"draft"},201);
}
