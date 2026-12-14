// البصمة المالية للمعاملة: الأتعاب موزعة على التكاليف وصافي الربح، مع الهامش
import Link from "next/link";
import { Fingerprint as FpIcon } from "lucide-react";
import { formatSAR } from "@/lib/format";
import type { Fingerprint } from "@/lib/tx-fingerprint";

// ترتيب مُتحقَّق منه (تباين الأزواج المتجاورة وعمى الألوان) في الوضعين
const SEG = [
  { key: "unreimbursed", label: "رسوم دفعها المكتب ولم تُسترد", color: "#e24d8b" },
  { key: "staff", label: "وقت الفريق", color: "#c9a45c" },
  { key: "external", label: "الإسناد الخارجي", color: "#e76624" },
  { key: "profit", label: "صافي الربح", color: "#00a888" },
] as const;

export default function FinanceFingerprint({ fp, rate }: { fp: Fingerprint; rate: number }) {
  const total = Math.max(fp.fee, fp.costs);
  const val = (k: (typeof SEG)[number]["key"]) => (k === "profit" ? Math.max(0, fp.profit) : fp[k]);
  const loss = fp.profit < 0;
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><FpIcon size={18} className="text-[#c9a45c]" aria-hidden="true" /> البصمة المالية</h2>
        <Link href="/requests/profitability" className="link ms-auto text-xs">تقرير الربحية</Link>
      </div>
      {fp.fee <= 0 && fp.costs <= 0 ? <p className="mt-2 text-sm text-neutral-500">لا أتعاب ولا تكاليف مسجلة لهذه المعاملة بعد.</p> : (
        <>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div><p className="text-xs text-neutral-500">الأتعاب</p><p className="nx-num text-xl font-bold">{formatSAR(fp.fee)}</p></div>
            <div><p className="text-xs text-neutral-500">{loss ? "الخسارة" : "صافي الربح"}</p><p className={`nx-num text-xl font-bold ${loss ? "text-[#c2410c]" : ""}`}>{formatSAR(fp.profit)}</p></div>
            <div><p className="text-xs text-neutral-500">الهامش</p><p className={`nx-num text-xl font-bold ${loss ? "text-[#c2410c]" : ""}`}>{fp.margin === null ? "—" : `${fp.margin}%`}</p></div>
          </div>
          {total > 0 && (
            <div className="mt-3 flex h-3.5 gap-0.5 overflow-hidden rounded-md" role="img" aria-label={`توزيع ${formatSAR(total)}: ${SEG.map((s) => `${s.label} ${formatSAR(val(s.key))}`).join("، ")}`}>
              {SEG.filter((s) => val(s.key) > 0).map((s) => (
                <span key={s.key} title={`${s.label}: ${formatSAR(val(s.key))}`} style={{ width: `${(val(s.key) / total) * 100}%`, background: s.color }} className="h-full first:rounded-s-md last:rounded-e-md" />
              ))}
            </div>
          )}
          <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {SEG.map((s) => (
              <li key={s.key} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{s.label}{s.key === "staff" && fp.hours > 0 && <span className="text-xs text-neutral-500"> ({fp.hours.toFixed(1)} ساعة)</span>}</span>
                <span className="nx-num">{formatSAR(s.key === "profit" ? fp.profit : fp[s.key])}</span>
              </li>
            ))}
          </ul>
          {loss && <p className="mt-2 text-xs font-semibold text-[#c2410c]">التكاليف تتجاوز الأتعاب بـ {formatSAR(-fp.profit)}.</p>}
        </>
      )}
      <p className="mt-3 text-[11px] text-neutral-500">
        {rate > 0 ? <>وقت الفريق محسوب بسعر ساعة موحد للمكتب ({formatSAR(rate)}) من سجل الوقت.</> : <>لم يُضبط سعر الساعة بعد، فوقت الفريق غير محتسب — يضبطه المدير من «تقرير الربحية».</>}
      </p>
    </div>
  );
}
