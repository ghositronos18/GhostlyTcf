import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

export async function POST(request: Request, { params }: { params: Promise<{questionId:string}> }) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const value = body.value as Record<string, unknown>;
  const status = value.status === "published" ? "published" : value.status === "archived" ? "archived" : null;
  if (!status) return jsonError(400,"invalid_request","Status must be published or archived.");
  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503,"storage_error","Admin database unavailable.");
  const { questionId } = await params;
  const { error } = await admin.from("questions").update({status}).eq("id",questionId);
  if (error) return jsonError(503,"storage_error","Could not update question.");
  await admin.from("admin_audit_log").insert({admin_email:adminUser.email ?? "",action:`question_${status}`,target_type:"question",target_id:questionId});
  return jsonOk({status:status,questionId});
}
