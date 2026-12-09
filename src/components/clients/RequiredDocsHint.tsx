"use client";

// تلميح فوري في نموذج المعاملة: المستندات المطلوبة للخدمة المختارة وما ينقص الشركة منها
import { useEffect, useRef, useState } from "react";
import type { DocType } from "@prisma/client";
import { DOC_TYPE_LABELS } from "@/lib/documents";

export default function RequiredDocsHint({ required, available }: { required: Record<string, DocType[]>; available: Record<string, DocType[]> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<{ co: string; svc: string }>({ co: "", svc: "" });
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () => setSel({
      co: form.querySelector<HTMLSelectElement>('select[name="companyId"]')?.value ?? "",
      svc: form.querySelector<HTMLSelectElement>('select[name="serviceTypeId"]')?.value ?? "",
    });
    read();
    form.addEventListener("change", read);
    return () => form.removeEventListener("change", read);
  }, []);
  const req = required[sel.svc] ?? [];
  const have = new Set(available[sel.co] ?? []);
  const missing = req.filter((t) => !have.has(t));
  return (
    <div ref={ref} className="sm:col-span-2 lg:col-span-3">
      {sel.svc && req.length > 0 && (
        <div className={`rounded-lg p-3 text-sm ${missing.length && sel.co ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
          <b>مستندات هذه الخدمة:</b> {req.map((t) => DOC_TYPE_LABELS[t]).join("، ")}.
          {sel.co && (missing.length
            ? <> <b>ناقص أو منتهٍ لدى الشركة:</b> {missing.map((t) => DOC_TYPE_LABELS[t]).join("، ")} — يمكنك طلبها من صفحة المعاملة بعد إنشائها.</>
            : " كل المستندات متوفرة وسارية ✅")}
        </div>
      )}
    </div>
  );
}
