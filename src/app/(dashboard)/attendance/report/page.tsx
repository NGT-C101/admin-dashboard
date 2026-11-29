import Link from "next/link";
import { FileDown } from "lucide-react";
import PrintButton from "@/components/PrintButton";
import { kpiTile } from "@/components/attendance/parts";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { type MonthSummary, attendanceData, commitmentRate, monthSummary } from "@/lib/attendance";
import { db } from "@/lib/db";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, minutesText, monthBounds, monthLabel } from "@/lib/time";

export const metadata = { title: "تقارير الحضور" };
const shift = (m: string, d: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + d, 1)).toISOString().slice(0, 7); };
const hours = (m: number) => (m / 60).toFixed(1);

function total(list: MonthSummary[]): MonthSummary {
  return list.reduce((a, s) => {
    for (const k of Object.keys(a) as (keyof MonthSummary)[]) a[k] += s[k];
    return a;
  }, { workdays: 0, present: 0, absent: 0, leave: 0, mission: 0, lateCount: 0, lateMinutes: 0, earlyCount: 0, earlyMinutes: 0, workedMinutes: 0, missingOut: 0, overtimeMinutes: 0 });
}

export default async function AttendanceReport({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireSection("attendance");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, hireDate: true },
  });
  const ids = emps.map((e) => e.id);

  // الشهر المختار + اتجاه آخر 6 أشهر
  const months = Array.from({ length: 6 }, (_, i) => shift(month, i - 5));
  const series = await Promise.all(months.map(async (m) => {
    const { start, end } = monthBounds(m);
    const last = new Date(end.getTime() - DAY_MS);
    const data = await attendanceData(ids, start, last);
    const rows = emps.map((e) => ({ e, s: monthSummary(e, start, last, data) }));
    return { m, rows, t: total(rows.map((r) => r.s)) };
  }));
  const cur = series[series.length - 1];
  const t = cur.t;
  const rate = commitmentRate(t);
  const topLate = [...cur.rows].filter((r) => r.s.lateMinutes > 0).sort((a, b) => b.s.lateMinutes - a.s.lateMinutes).slice(0, 8);
  const maxLate = Math.max(1, ...topLate.map((r) => r.s.lateMinutes));

  // رسم الاتجاه (الأقدم يميناً)
  const W = 520, H = 170, pb = 24, pt = 16;
  const pts = series.map((x, i) => ({ x: W - 30 - (i * (W - 60)) / 5, v: commitmentRate(x.t), m: x.m }));
  const yv = (v: number) => pt + (H - pb - pt) * (1 - (Math.max(60, v) - 60) / 40);
  const path = pts.filter((p) => p.v !== null).map((p, i) => `${i ? "L" : "M"}${p.x} ${yv(p.v!)}`).join(" ");

  return (
    <div className="space-y-6">
      <PageHeader title="تقارير الحضور" crumbs={[{ label: "الحضور والانصراف", href: "/attendance/today" }, { label: "التقارير" }]} />
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <Link href={`/attendance/report?month=${shift(month, -1)}`} className="btn-secondary !py-1.5">→ السابق</Link>
        <form className="flex items-end gap-2"><MonthField name="month" defaultValue={month} /><button className="btn-secondary !py-1.5">عرض</button></form>
        <Link href={`/attendance/report?month=${shift(month, 1)}`} className="btn-secondary !py-1.5">التالي ←</Link>
        <a href={`/api/export/attendance?month=${month}`} className="btn-secondary"><FileDown size={16} /> تصدير Excel</a>
        <PrintButton />
      </div>
      <h2 className="text-lg font-semibold text-gold-300">{monthLabel(month)}</h2>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpiTile("نسبة الالتزام", rate === null ? "—" : `${rate}%`, rate !== null && rate < 90 ? "text-amber-300" : "text-emerald-300")}
        {kpiTile("أيام غياب", t.absent, t.absent ? "text-rose-300" : "text-white")}
        {kpiTile("ساعات التأخير", hours(t.lateMinutes), t.lateMinutes ? "text-amber-300" : "text-white", `${t.lateCount} مرة`)}
        {kpiTile("انصراف مبكر", hours(t.earlyMinutes), "text-white", `${t.earlyCount} مرة`)}
        {kpiTile("أيام مأمورية / عن بُعد", t.mission, "text-gold-300")}
        {kpiTile("عمل إضافي معتمد (ساعة)", hours(t.overtimeMinutes), "text-emerald-300")}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <figure className="card p-4">
          <figcaption className="mb-2 font-semibold">اتجاه الالتزام — آخر 6 أشهر</figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" direction="ltr" role="img" aria-label="اتجاه نسبة الالتزام">
            {[60, 70, 80, 90, 100].map((v) => (
              <g key={v}><line x1={20} x2={W - 34} y1={yv(v)} y2={yv(v)} className="stroke-neutral-100" />
                <text x={W - 2} y={yv(v) + 3} textAnchor="end" className="fill-neutral-400 text-[10px]">{v}%</text></g>
            ))}
            <path d={path} fill="none" className="stroke-navy-800" strokeWidth={2.5} />
            {pts.map((p) => (
              <g key={p.m}>
                {p.v !== null && <circle cx={p.x} cy={yv(p.v)} r={4.5} className={p.m === month ? "fill-gold-500" : "fill-navy-800"}><title>{`${monthLabel(p.m)}: ${p.v}%`}</title></circle>}
                {p.v !== null && <text x={p.x} y={yv(p.v) - 8} textAnchor="middle" className="fill-navy-900 text-[10px] font-semibold">{p.v}%</text>}
                <text x={p.x} y={H - 6} textAnchor="middle" className="fill-neutral-500 text-[10px]">{GREGORIAN_MONTHS[Number(p.m.slice(5)) - 1]}</text>
              </g>
            ))}
          </svg>
        </figure>
        <figure className="card p-4">
          <figcaption className="mb-3 font-semibold">الأكثر تأخيراً في الشهر</figcaption>
          {topLate.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">لا يوجد تأخير هذا الشهر</p> : (
            <ul className="space-y-2">
              {topLate.map(({ e, s }) => (
                <li key={e.id} className="grid grid-cols-[8rem_1fr_auto] items-center gap-2 text-sm">
                  <span className="truncate">{e.fullName}</span>
                  <span className="h-3 rounded-full bg-neutral-100"><span className="block h-3 rounded-full bg-amber-500" style={{ width: `${(s.lateMinutes / maxLate) * 100}%` }} /></span>
                  <span className="text-xs tabular-nums text-neutral-600">{minutesText(s.lateMinutes)} · {s.lateCount} مرة</span>
                </li>
              ))}
            </ul>
          )}
        </figure>
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>الموظف</th><th>أيام العمل</th><th>حضور</th><th>مأمورية</th><th>إجازة</th><th>غياب</th><th>التأخير</th>
              <th>انصراف مبكر</th><th>متوسط ساعات اليوم</th><th>بدون انصراف</th><th>إضافي معتمد</th><th>الالتزام</th>
            </tr>
          </thead>
          <tbody>
            {cur.rows.map(({ e, s }) => {
              const r = commitmentRate(s);
              const avg = s.present - s.missingOut > 0 ? s.workedMinutes / (s.present - s.missingOut) : 0;
              return (
                <tr key={e.id}>
                  <td><Link href={`/attendance/calendar?month=${month}&emp=${e.id}`} className="link">{e.fullName}</Link><div className="text-xs text-neutral-500">{e.jobTitle}</div></td>
                  <td>{s.workdays}</td><td className="text-emerald-700">{s.present}</td><td className="text-amber-700">{s.mission}</td><td className="text-sky-700">{s.leave}</td>
                  <td className={s.absent ? "text-rose-600 font-semibold" : ""}>{s.absent}</td>
                  <td className={s.lateMinutes ? "text-amber-700" : ""}>{s.lateCount} <span className="text-xs text-neutral-500">({minutesText(s.lateMinutes)})</span></td>
                  <td className={s.earlyMinutes ? "text-rose-600" : ""}>{s.earlyCount} <span className="text-xs text-neutral-500">({minutesText(s.earlyMinutes)})</span></td>
                  <td className="tabular-nums">{avg ? minutesText(Math.round(avg)) : "—"}</td>
                  <td className={s.missingOut ? "text-amber-700" : "text-neutral-400"}>{s.missingOut}</td>
                  <td className="tabular-nums">{s.overtimeMinutes ? minutesText(s.overtimeMinutes) : "—"}</td>
                  <td>{r === null ? "—" : (
                    <div className="flex items-center gap-2"><div className="h-1.5 w-16 rounded-full bg-neutral-200 overflow-hidden">
                      <div className={`h-full ${r >= 95 ? "bg-emerald-600" : r >= 85 ? "bg-amber-500" : "bg-rose-500"}`} style={{ width: `${r}%` }} /></div>{r}%</div>
                  )}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-navy-200">الالتزام = (أيام الحضور + المأمورية + الإجازة) ÷ أيام العمل حتى اليوم. العطلات الأسبوعية والرسمية لا تُحتسب.</p>
    </div>
  );
}
