// خريطة الضغط التشغيلي: الموظفون × الأيام الـ14 القادمة، شدة اللون = عدد المواعيد المستحقة (تدرج أزرق واحد)
import Link from "next/link";

type Row = { id: string; name: string; open: number; overdue: number; cells: number[] };
const DAYS = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
// خطوات التدرج من فاتح إلى داكن (على الخلفية الداكنة يزداد التشبع)
const STEPS = ["transparent", "rgba(233,196,106,.22)", "rgba(233,196,106,.45)", "rgba(233,196,106,.7)", "#e9c46a"];
const step = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);

export default function PressureHeat({ days, rows }: { days: Date[]; rows: Row[] }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-[var(--nx-muted)]">لا توجد معاملات جارية مسندة لموظفين.</p>;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-[3px] text-xs">
          <thead>
            <tr className="text-[var(--nx-faint)]">
              <th className="text-start font-medium">الموظف</th>
              <th className="font-medium">الجارية</th>
              <th className="font-medium">متأخرة</th>
              {days.map((d, i) => (
                <th key={i} className={`font-medium ${d.getUTCDay() === 5 || d.getUTCDay() === 6 ? "opacity-50" : ""}`}>
                  <span className="block">{i === 0 ? "اليوم" : DAYS[d.getUTCDay()]}</span>
                  <span className="nx-num">{d.getUTCDate()}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="max-w-32 truncate py-1 pe-2 font-medium"><Link href={`/requests/all?assignee=${r.id}&status=open`} className="hover:underline">{r.name}</Link></td>
                <td className="nx-num text-center">{r.open}</td>
                <td className={`nx-num rounded-md text-center ${r.overdue ? "bg-[#e76624]/20 font-bold text-[#f0a07a]" : "text-[var(--nx-faint)]"}`}>{r.overdue || "—"}</td>
                {r.cells.map((c, i) => (
                  <td key={i} className={`nx-num h-8 min-w-8 rounded-md text-center ${!c ? "text-transparent" : step(c) >= 3 ? "font-semibold text-white" : "font-semibold text-[var(--nx-fg)]"}`}
                    style={{ background: STEPS[step(c)], outline: c ? undefined : "1px solid var(--nx-line)" }}
                    title={`${r.name} — ${i === 0 ? "اليوم" : DAYS[days[i].getUTCDay()]} ${days[i].getUTCDate()}: ${c} موعد`}>
                    {c || "·"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[var(--nx-muted)]">
        <span>عدد المواعيد المستحقة في اليوم:</span>
        {[["1", 1], ["2", 2], ["3–4", 3], ["5+", 4]].map(([l, s]) => (
          <span key={l} className="inline-flex items-center gap-1"><span className="size-3 rounded" style={{ background: STEPS[s as number] }} />{l}</span>
        ))}
        <span className="ms-auto">الجمعة والسبت باهتان</span>
      </div>
    </div>
  );
}
