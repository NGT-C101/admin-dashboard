// ربحية الإدارات (للحسابات فقط): إيراد خدمات كل إدارة منفّذة مقابل رواتبها وتكاليفها المباشرة ومشترياتها
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { monthName, parsePeriod } from "@/lib/finance-report";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { UNASSIGNED, unitProfits } from "@/lib/unit-profit";

export const metadata = { title: "ربحية الإدارات" };

export default async function UnitProfitabilityPage({ searchParams }: { searchParams: Promise<{ year?: string; period?: string; all?: string }> }) {
  await requireSection("accounts");
  const sp = await searchParams;
  const today = riyadhToday();
  const p = parsePeriod(sp.year, sp.period, today);
  const rows = await unitProfits(p.start, p.end);
  const tot = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, costs: a.costs + r.costs, profit: a.profit + r.profit }), { revenue: 0, costs: 0, profit: 0 });
  const losing = rows.filter((r) => r.unitId !== UNASSIGNED && r.profit < 0).length;
  const unassigned = rows.find((r) => r.unitId === UNASSIGNED);
  const years = Array.from({ length: 4 }, (_, i) => today.getUTCFullYear() - i);

  // الإدارات بلا إيراد ولا تكلفة في الفترة تُخفى افتراضياً
  const idle = rows.filter((r) => !r.revenue && !r.costs);
  const shown = sp.all === "1" ? rows : rows.filter((r) => r.revenue || r.costs);
  const toggle = `?${new URLSearchParams({ year: String(p.year), period: p.key, ...(sp.all === "1" ? {} : { all: "1" }) })}`;
  const tone = (v: number) => (v < 0 ? "text-rose-700" : v > 0 ? "text-emerald-700" : "text-neutral-500");

  // تجميع حسب القسم مع إجمالي لكل قسم
  const sections = new Map<string, { id: string | null; name: string; rows: typeof rows }>();
  for (const r of shown) {
    const k = r.sectionId ?? UNASSIGNED;
    if (!sections.has(k)) sections.set(k, { id: r.sectionId, name: r.sectionName, rows: [] });
    sections.get(k)!.rows.push(r);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="ربحية الإدارات" crumbs={[{ label: "الحسابات" }, { label: "ربحية الإدارات" }]} />
      <form className="flex flex-wrap items-end gap-2">
        <select name="year" defaultValue={p.year} className="input w-auto" aria-label="السنة">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <select name="period" defaultValue={p.key} className="input w-auto" aria-label="الفترة">
          <option value="year">السنة كاملة</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={`q${n}`}>الربع {n}</option>)}
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={`m${m + 1}`}>{monthName(m)}</option>)}
        </select>
        {sp.all === "1" && <input type="hidden" name="all" value="1" />}
        <button className="btn-secondary">عرض</button>
        <span className="text-sm text-navy-100">{p.label}</span>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-dark p-4"><div className="text-sm text-navy-100">إيراد الخدمات (قبل الضريبة)</div><div className="stat-value text-white">{formatSAR(tot.revenue)}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">تكاليف الإدارات</div><div className="stat-value text-white">{formatSAR(tot.costs)}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">صافي المساهمة</div><div className={`stat-value ${tot.profit < 0 ? "text-rose-300" : "text-white"}`}>{formatSAR(tot.profit)}</div><div className="text-xs font-semibold text-gold-300">{tot.revenue > 0 ? `هامش ${Math.round((tot.profit / tot.revenue) * 100)}%` : "—"}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">إدارات بخسارة</div><div className={`stat-value ${losing ? "text-rose-300" : "text-white"}`}>{losing}</div><div className="text-xs font-semibold text-gold-300">من {rows.filter((r) => r.unitId !== UNASSIGNED).length} إدارة</div></div>
      </div>

      {unassigned && unassigned.revenue > 0 && (
        <div className="card border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          إيراد بقيمة <b>{formatSAR(unassigned.revenue)}</b> لم يُنسب لإدارة لأن خدمته غير مربوطة بإدارة منفّذة.{" "}
          <Link href="/requests/services" className="link">ربط الخدمات بالإدارات</Link>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[980px]">
          <thead><tr><th>الإدارة</th><th>الأعضاء</th><th>المعاملات</th><th>الإيراد</th><th>الرواتب</th><th>تكاليف المعاملات</th><th>المشتريات</th><th>صافي المساهمة</th><th>الهامش</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-neutral-500">لا توجد حركة على الإدارات في الفترة</td></tr>}
            {[...sections.values()].map((s) => {
              const st = s.rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, costs: a.costs + r.costs, profit: a.profit + r.profit }), { revenue: 0, costs: 0, profit: 0 });
              return [
                <tr key={`s-${s.id ?? UNASSIGNED}`} className="bg-neutral-50">
                  <td colSpan={3} className="font-bold">{s.id ? <Link href={`/org/${s.id}`} className="link">{s.name}</Link> : "خارج الأقسام"}</td>
                  <td className="whitespace-nowrap font-semibold">{formatSAR(st.revenue)}</td>
                  <td colSpan={3} className="whitespace-nowrap text-neutral-600">التكاليف: {formatSAR(st.costs)}</td>
                  <td className={`whitespace-nowrap font-bold ${tone(st.profit)}`}>{formatSAR(st.profit)}</td>
                  <td className="tabular-nums">{st.revenue > 0 ? `${Math.round((st.profit / st.revenue) * 100)}%` : "—"}</td>
                </tr>,
                ...s.rows.map((r) => (
                  <tr key={r.unitId}>
                    <td className="ps-6">{r.unitName}</td>
                    <td className="tabular-nums">{r.unitId === UNASSIGNED ? "—" : r.members}</td>
                    <td className="tabular-nums">{r.txCount}</td>
                    <td className="whitespace-nowrap">{formatSAR(r.revenue)}</td>
                    <td className="whitespace-nowrap">{formatSAR(r.salaries)}</td>
                    <td className="whitespace-nowrap">{formatSAR(r.direct)}</td>
                    <td className="whitespace-nowrap">{formatSAR(r.purchases)}</td>
                    <td className={`whitespace-nowrap font-semibold ${tone(r.profit)}`}>{formatSAR(r.profit)}</td>
                    <td className={`tabular-nums ${r.margin !== null && r.margin < 0 ? "font-bold text-rose-700" : ""}`}>{r.margin === null ? "—" : `${r.margin}%`}</td>
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
      {idle.length > 0 && (
        <div className="text-sm text-navy-100">
          {sp.all === "1" ? "تُعرض كل الإدارات." : `${idle.length} إدارة بلا إيراد ولا تكلفة في الفترة مخفية.`}{" "}
          <Link href={toggle} className="font-semibold text-gold-300 hover:underline">{sp.all === "1" ? "إخفاء الإدارات بلا حركة" : "إظهار كل الإدارات"}</Link>
        </div>
      )}
      <p className="text-xs text-navy-100">الإيراد = سطور الفواتير الصادرة في الفترة قبل الضريبة، منسوبة للإدارة المنفّذة لخدمة السطر (أو لخدمة معاملة الفاتورة). الرواتب = إجمالي مسيرات الفترة المعتمدة لأعضاء الإدارة. تكاليف المعاملات = الإسناد الخارجي والرسوم الحكومية غير المستردة ومصروفات المعاملات (دون ضريبة المدخلات) لمعاملات خدمات الإدارة التي بدأت في الفترة. المشتريات = طلبات الشراء المستلمة في الفترة حسب إدارة مقدّم الطلب. المصروفات العامة غير المرتبطة بمعاملة لا تُوزَّع. تظهر هذه الصفحة لقسم الحسابات فقط.</p>
    </div>
  );
}
