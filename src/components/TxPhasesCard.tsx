// بطاقة «مسار المعاملة»: شريط لكل مرحلة بطول مدتها، والجزء الذي تجاوز حدّ المرحلة بالأحمر
import { History } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { txPhases } from "@/lib/tx-phases";

type Data = NonNullable<Awaited<ReturnType<typeof txPhases>>>;

export default function TxPhasesCard({ data }: { data: Data }) {
  const { phases } = data;
  if (!phases.length) return null;
  const max = Math.max(1, ...phases.map((p) => Math.max(p.days, p.maxDays ?? 0)));
  const pct = (n: number) => `${Math.max(1.5, (n / max) * 100)}%`;
  const overSla = data.sla != null && data.total > data.sla + data.waited;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><History size={16} /> مسار المعاملة</h2>
      <p className="mt-0.5 text-xs text-neutral-500">
        العمر {data.total} يوم{data.sla != null ? ` — المعيار ${data.sla} يوم` : ""}{data.waited ? ` — منها ${data.waited} يوم بانتظار العميل` : ""}
        {overSla && <span className="text-red-600"> — تجاوزت مدة الخدمة</span>}
      </p>
      <ol className="mt-3 space-y-2.5">
        {phases.map((p, i) => {
          const over = p.maxDays != null && p.days > p.maxDays;
          return (
            <li key={i} title={`من ${formatDate(p.from)}`}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={`min-w-0 truncate ${p.current ? "font-semibold" : ""}`}>
                  {p.name}{p.current ? " (الحالية)" : ""}{p.back && <span className="text-amber-700"> — رجوع</span>}
                </span>
                <span className={`shrink-0 tabular-nums ${over ? "font-semibold text-red-600" : "text-neutral-500"}`}>{p.days} يوم{p.maxDays != null ? ` / ${p.maxDays}` : ""}</span>
              </div>
              <div className="relative mt-1 h-2 rounded-full bg-neutral-100" role="img" aria-label={`${p.name}: ${p.days} يوم${over ? "، تجاوزت الحد" : ""}`}>
                <div className={`absolute inset-y-0 start-0 rounded-full ${p.current ? "bg-sky-500" : "bg-sky-300"}`} style={{ width: pct(over ? p.maxDays! : p.days) }} />
                {over && <div className="absolute inset-y-0 rounded-e-full bg-red-500" style={{ insetInlineStart: pct(p.maxDays!), width: `${((p.days - p.maxDays!) / max) * 100}%` }} />}
                {p.maxDays != null && !over && <div className="absolute inset-y-[-2px] w-px bg-neutral-400" style={{ insetInlineStart: pct(p.maxDays) }} />}
              </div>
            </li>
          );
        })}
      </ol>
      {(data.govNotes > 0 || data.extensions > 0) && (
        <p className="mt-3 text-[11px] text-neutral-500">{data.govNotes ? `ملاحظات الجهة: ${data.govNotes}` : ""}{data.govNotes && data.extensions ? " — " : ""}{data.extensions ? `طلبات التأجيل: ${data.extensions}` : ""}</p>
      )}
    </div>
  );
}
