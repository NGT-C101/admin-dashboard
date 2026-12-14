// سجل التصعيد الآلي للمعاملة + القاعدة المطبقة (تأخر الموعد 1/3/7 أيام، وتجاوز مهلة المرحلة)
import { ShieldAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { DUE_ESCALATION, daysAr } from "@/lib/tx-workflow";

type Row = { id: string; kind: "DUE" | "STAGE"; level: number; reason: string; notified: string[]; createdAt: Date };
const LEVEL = ["", "الموظف المسؤول", "المدير المباشر", "إدارة المعاملات"];
// اللون للنقطة والإطار فقط، والنص بلون النص الأساسي ليُقرأ في الوضعين
const HUE = ["", "#338ced", "#d28e05", "#e76624"];

export default function EscalationCard({ rows, stageMax }: { rows: Row[]; stageMax: number | null }) {
  return (
    <div className="card p-5">
      <h2 className="mb-1 flex items-center gap-2 font-semibold"><ShieldAlert size={18} className="text-[#e76624]" aria-hidden="true" /> التصعيد التلقائي</h2>
      <p className="mb-4 text-xs text-neutral-500">
        عند تأخر الموعد: بعد {daysAr(DUE_ESCALATION[0])} تنبيه للمسؤول، وبعد {daysAr(DUE_ESCALATION[1])} للمدير المباشر، وبعد {daysAr(DUE_ESCALATION[2])} لإدارة المعاملات.
        {stageMax ? ` وعند تجاوز مهلة المرحلة (${daysAr(stageMax)}) يُصعَّد للمدير ثم للإدارة.` : ""}
      </p>
      {rows.length === 0 ? <p className="text-sm text-neutral-500">لم تُصعَّد هذه المعاملة.</p> : (
        <ol className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.id} className="rounded-xl border border-neutral-200 p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: HUE[r.level] ?? HUE[3] }}><span className="size-2 rounded-full" style={{ background: HUE[r.level] ?? HUE[3] }} aria-hidden="true" />المستوى {r.level}: {LEVEL[r.level] ?? "الإدارة"}</span>
                <span className="text-xs text-neutral-500">{r.kind === "DUE" ? "تأخر الموعد" : "تجاوز مهلة المرحلة"}</span>
                <span className="nx-num ms-auto text-xs text-neutral-500">{formatDateTime(r.createdAt)}</span>
              </div>
              <p className="mt-1.5 text-sm">{r.reason}</p>
              {r.notified.length > 0 && <p className="mt-1 text-xs text-neutral-500">أُبلغ: {r.notified.join("، ")}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
