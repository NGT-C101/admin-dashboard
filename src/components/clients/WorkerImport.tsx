"use client";

// استيراد العمالة من Excel (تصدير قوى أو القالب)
import { useActionState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { importWorkers } from "@/app/(dashboard)/clients/worker-actions";

export default function WorkerImport({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(importWorkers, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="companyId" value={companyId} />
      <p className="text-sm text-neutral-600">
        ارفع ملف Excel بأعمدة: الاسم، رقم الإقامة، الجنسية، المهنة، انتهاء الإقامة، انتهاء رخصة العمل، انتهاء التأمين الطبي، انتهاء الجواز.
        التواريخ ميلادية أو هجرية. العامل المسجّل بنفس رقم الإقامة تُحدَّث بياناته.
      </p>
      <a href={`/api/clients/workers?companyId=${companyId}`} className="link text-sm">تنزيل القالب (مع العمالة الحالية)</a>
      <input name="file" type="file" required accept=".xlsx" aria-label="ملف Excel"
        className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-neutral-100 file:px-4 file:py-2" />
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-600">{state.error}</p>}
      {state?.success && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm font-medium text-emerald-800">{state.success}</p>}
      {state?.notes && state.notes.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-semibold text-amber-700">ملاحظات عولجت تلقائياً ({state.notes.length}) — لم تمنع الاستيراد</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
            {state.notes.map((e, i) => <li key={i} className="rounded bg-amber-50 px-3 py-1 text-amber-950">صف {e.row}: {e.msg}</li>)}
          </ul>
        </div>
      )}
      <button disabled={pending} className="btn-success"><FileSpreadsheet size={16} /> {pending ? "جارٍ الاستيراد…" : "استيراد"}</button>
    </form>
  );
}
