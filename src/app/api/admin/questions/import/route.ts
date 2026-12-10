import { z } from "zod";
import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody, parseWithSchema } from "@/lib/api/http";

const ItemSchema = z.object({
  id:z.string().min(1).max(120), test_id:z.string().min(1).max(120), content_version:z.string().min(1).max(120),
  module:z.enum(["listening","reading","writing","speaking"]), question_number:z.number().int().positive(), cefr_level:z.enum(["A1","A2","B1","B2","C1","C2"]),
  prompt_text:z.string().min(1), options_json:z.array(z.object({id:z.string(),text:z.string()})).min(2), correct_option_id:z.string().min(1),
  exam:z.enum(["TCF Canada","TCF Tout Public","TEF Canada"]).optional(), audio_object_key:z.string().nullable().optional(),
  passage_text:z.string().nullable().optional(), transcript_fr:z.string().nullable().optional(), translation_en:z.string().nullable().optional(),
  key_sentence:z.string().nullable().optional(), explanation_en:z.string().min(1), distractor_explanations:z.record(z.string(), z.string()).nullable().optional(), vocabulary_json:z.array(z.any()).nullable().optional()
});
const BatchSchema = z.array(ItemSchema).min(1).max(200);

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();
  const body = await readJsonBody(request, 2_000_000);
  if (!body.ok) return body.response;
  const parsed = parseWithSchema(BatchSchema, body.value);
  if (!parsed.ok) return parsed.response;
  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503,"storage_error","Admin database unavailable.");
  const rows = parsed.value.map((item) => ({...item, exam:item.exam ?? "TCF Canada", status:"draft", is_duplicate:false, duplicate_frequency:1}));
  const { error, data } = await admin.from("questions").upsert(rows,{onConflict:"id"}).select("id");
  if (error) return jsonError(400,"import_failed","Question batch could not be imported.");
  await admin.from("admin_audit_log").insert({admin_email:adminUser.email ?? "",action:"question_json_import",target_type:"question_batch",target_id:String((data ?? []).length)});
  return jsonOk({status:"draft", imported:(data ?? []).length});
}
