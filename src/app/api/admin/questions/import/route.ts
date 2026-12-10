import { z } from "zod";
import { requireAdminApi, adminNotFoundResponse } from "@/lib/admin/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSameOrigin, jsonOk, jsonError, readJsonBody } from "@/lib/api/http";

const ItemSchema = z.object({
  id:z.string().min(1).max(120), test_id:z.string().min(1).max(120), content_version:z.string().min(1).max(120),
  module:z.enum(["listening","reading","writing","speaking"]), question_number:z.number().int().positive(), cefr_level:z.enum(["A1","A2","B1","B2","C1","C2"]),
  prompt_text:z.string().min(1), options_json:z.array(z.object({id:z.string(),text:z.string()})).min(2), correct_option_id:z.string().min(1),
  exam:z.literal("TCF Canada").optional(), audio_object_key:z.string().nullable().optional(),
  title:z.string().max(200).nullable().optional(),
  passage_text:z.string().nullable().optional(), transcript_fr:z.string().nullable().optional(), translation_en:z.string().nullable().optional(),
  key_sentence:z.string().nullable().optional(), explanation_en:z.string().min(1), distractor_explanations:z.record(z.string(), z.string()).nullable().optional(), vocabulary_json:z.array(z.any()).nullable().optional(),
  is_duplicate:z.boolean().optional(), canonical_question_id:z.string().nullable().optional(), duplicate_frequency:z.number().int().min(1).optional(), preview_rank:z.number().int().positive().nullable().optional()
});
const BatchSchema = z.array(ItemSchema).min(1).max(200);

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403,"cross_origin_request","Cross-origin requests are not allowed.");
  const adminUser = await requireAdminApi();
  if (!adminUser) return adminNotFoundResponse();
  const body = await readJsonBody(request, 2_000_000);
  if (!body.ok) return body.response;
  const isEnvelope = body.value && typeof body.value === "object" && !Array.isArray(body.value);
  const envelope = isEnvelope ? body.value as Record<string,unknown> : null;
  const rawItems = envelope ? envelope.items : body.value;
  if(!Array.isArray(rawItems))return jsonError(400,"invalid_request","items must be an array.");
  if(rawItems.length===0||rawItems.length>200)return jsonError(400,"invalid_request","Import must contain 1 to 200 records.");
  const validItems:any[]=[];
  const invalidItems:{id:string;reason:string}[]=[];
  const seenInFile=new Set<string>();
  for(const [index,raw] of rawItems.entries()){
    const parsedItem=ItemSchema.safeParse(raw);
    if(!parsedItem.success){const id=raw && typeof raw=== "object" && "id" in raw && typeof (raw as Record<string,unknown>).id=== "string" ? String((raw as Record<string,unknown>).id) : `row-${index+1}`; invalidItems.push({id,reason:parsedItem.error.issues[0]?.message ?? "Invalid record."});continue;}
    const item=parsedItem.data;
    if(seenInFile.has(item.id)){invalidItems.push({id:item.id,reason:"Duplicate stable ID inside import."});continue;} seenInFile.add(item.id);
    if(item.module!== "listening" && item.module!== "reading"){invalidItems.push({id:item.id,reason:"Import supports Listening and Reading only."});continue;}
    validItems.push(item);
  }
  const admin = createAdminSupabaseClient();
  if (!admin) return jsonError(503,"storage_error","Admin database unavailable.");

  if(envelope?.confirmImport !== true){
    return jsonOk({preview:true,status:"draft",valid:validItems.map((item)=>item.id),invalid:invalidItems,requiresConfirmation:true});
  }

  const saved:string[]=[]; const rejected:{id:string;reason:string}[]=[...invalidItems]; const failed:{id:string;reason:string}[]=[];
  for(const item of validItems){
    const record={...item,exam:item.exam ?? "TCF Canada",status:"draft",is_duplicate:item.is_duplicate ?? false,canonical_question_id:item.canonical_question_id ?? null,duplicate_frequency:item.duplicate_frequency ?? 1,preview_rank:item.preview_rank ?? null};
    const {data,error}=await admin.rpc("admin_create_question",{p_record:record,p_admin_email:adminUser.email??""});
    if(error){failed.push({id:item.id,reason:"Persistence failed."});continue;}
    const result=data as Record<string,unknown>;
    if(result.status=== "success")saved.push(item.id);
    else if(result.status=== "duplicate_id")rejected.push({id:item.id,reason:"Stable ID already exists."});
    else rejected.push({id:item.id,reason:String(result.reason ?? "Validation rejected.")});
  }
  return jsonOk({preview:false,status:"draft",saved,rejected,failed,counts:{saved:saved.length,rejected:rejected.length,failed:failed.length}});
}
