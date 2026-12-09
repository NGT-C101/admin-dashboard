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
      {state?.errors && (
        <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
          {state.errors.map((e, i) => <li key={i} className="rounded bg-rose-50 px-3 py-1 text-rose-800">صف {e.row}: {e.msg}</li>)}
        </ul>
      )}
      {state?.success && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm font-medium text-emerald-800">{state.success}</p>}
      <button disabled={pending} className="btn-success"><FileSpreadsheet size={16} /> {pending ? "جارٍ الاستيراد…" : "استيراد"}</button>
    </form>
  );
}
