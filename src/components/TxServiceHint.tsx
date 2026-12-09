"use client";

// تلميح فوري في نموذج المعاملة الجديدة: المدة المعيارية للخدمة، والتنبيه لمعاملة جارية مماثلة لنفس الشركة
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Open = { id: string; no: string; title: string; companyId: string; serviceTypeId: string };

export default function TxServiceHint({ sla, open }: { sla: Record<string, number>; open: Open[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState({ co: "", svc: "" });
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
  const days = sla[sel.svc];
  const dups = sel.co && sel.svc ? open.filter((t) => t.companyId === sel.co && t.serviceTypeId === sel.svc) : [];
  return (
    <div ref={ref} className="space-y-2 sm:col-span-2 lg:col-span-3">
      {dups.length > 0 && (
        <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          <b>تنبيه تكرار:</b> توجد معاملة جارية للخدمة نفسها لهذه الشركة —{" "}
          {dups.map((d, i) => (
            <span key={d.id}>{i > 0 && "، "}<Link href={`/requests/all/${d.id}`} target="_blank" className="font-semibold underline" dir="ltr">{d.no}</Link> {d.title}</span>
          ))}
          . تأكد قبل فتح معاملة جديدة.
        </div>
      )}
      {days ? (
        <p className="text-xs text-neutral-500">المدة المعيارية لهذه الخدمة {days === 1 ? "يوم واحد" : days === 2 ? "يومان" : days <= 10 ? `${days} أيام` : `${days} يوماً`} — إن تُرك الموعد المستهدف فارغاً يُحدَّد تلقائياً بها.</p>
      ) : null}
    </div>
  );
}
