import { CreateQuestionForm } from "@/components/admin/CreateQuestionForm";

export const dynamic="force-dynamic";

export default function NewQuestionPage(){
  return <div className="space-y-5"><div><p className="font-mono text-xs text-sky-400">NEW QUESTION</p><h1 className="text-2xl font-semibold">Add Listening or Reading Question</h1></div><CreateQuestionForm /></div>;
}
