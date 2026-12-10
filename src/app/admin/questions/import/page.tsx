import { QuestionImportPanel } from "@/components/admin/QuestionImportPanel";
export const dynamic="force-dynamic";
export default function ImportQuestionsPage(){return <div className="space-y-5"><div><p className="font-mono text-xs text-sky-400">JSON IMPORT</p><h1 className="text-2xl font-semibold">Import Questions</h1></div><QuestionImportPanel /></div>;}
