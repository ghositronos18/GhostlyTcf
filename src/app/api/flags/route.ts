import { requireApiUser } from "@/lib/api/guards";
import { requireAdminClient } from "@/lib/api/guards";
import { isSameOrigin,jsonOk,jsonError,readJsonBody } from "@/lib/api/http";

export async function POST(request:Request){
 if(!isSameOrigin(request))return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
 const auth=await requireApiUser();if("response" in auth)return auth.response;
 const body=await readJsonBody(request);if(!body.ok)return body.response;
 const v=body.value as Record<string,unknown>; const questionId=typeof v.questionId==="string"?v.questionId:null; const note=typeof v.note==="string"?v.note.slice(0,500):null;
 if(!questionId)return jsonError(400,"invalid_request","questionId is required.");
 const admin=requireAdminClient();if("response" in admin)return admin.response;
 const {data,error}=await admin.admin.rpc("create_question_flag",{p_question_id:questionId,p_student_user_id:auth.user.id,p_student_answer:typeof v.studentAnswer==="string"?v.studentAnswer:null,p_ai_score:v.aiScore??null,p_ai_explanation:typeof v.aiExplanation==="string"?v.aiExplanation:null,p_student_note:note});
 if(error)return jsonError(503,"storage_error","Could not create flag.");
 const r=data as Record<string,unknown>;if(r.status==="rate_limited")return jsonError(429,"flag_rate_limited","Too many flags have been submitted this hour.");
 return jsonOk({status:"open"},201);
}
