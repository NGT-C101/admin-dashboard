import { Download } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import Link from "next/link";
import { changePct, financeReport, monthName, parsePeriod, prevPeriod } from "@/lib/finance-report";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

type SP = { year?: string; period?: string };

export default async function FinanceReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSection("accounts");
  const sp = await searchParams;
  const today = riyadhToday();
  const p = parsePeriod(sp.year, sp.period, today);
  const pp = prevPeriod(p);
  const [r, b] = await Promise.all([financeReport(p), financeReport(pp)]);
  // سطر المقارنة تحت كل مؤشر: الفرق ونسبته عن الفترة السابقة (الارتفاع جيد إلا في المصروفات)
  const Delta = ({ now, before, goodUp = true }: { now: number; before: number; goodUp?: boolean }) => {
    const pct = changePct(now, before), diff = now - before;
    if (!diff) return <div className="text-[11px] text-navy-100">مثل {pp.label}</div>;
    const good = diff > 0 === goodUp;
    return <div className={`text-[11px] font-semibold ${good ? "text-emerald-300" : "text-rose-300"}`}>{diff > 0 ? "▲" : "▼"} {formatSAR(Math.abs(diff))}{pct != null ? ` (${Math.abs(pct)}%)` : ""} عن {pp.label}</div>;
  };
  const prevLine = new Map(b.expenseLines.map((l) => [l.label, l.value]));
  const years = Array.from({ length: 4 }, (_, i) => today.getUTCFullYear() - i);
  const max = Math.max(1, ...r.months.flatMap((m) => [m.revenue, m.expenses]));
  const margin = r.revenue > 0 ? Math.round((r.profit / r.revenue) * 100) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="التقارير المالية" crumbs={[{ label: "الحسابات" }, { label: "التقارير المالية" }]}
        actions={<a href={`/api/accounts/report?year=${p.year}&period=${p.key}`} className="btn-secondary"><Download size={16} /> تصدير Excel</a>} />

      <form className="flex flex-wrap items-end gap-2">
        <select name="year" defaultValue={p.year} className="input w-auto" aria-label="السنة">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <select name="period" defaultValue={p.key} className="input w-auto" aria-label="الفترة">
          <option value="year">السنة كاملة</option>
          {[1, 2, 3, 4].map((q) => <option key={q} value={`q${q}`}>الربع {q}</option>)}
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={`m${m + 1}`}>{monthName(m)}</option>)}
        </select>
        <button className="btn-secondary">عرض</button>
        <span className="text-sm text-neutral-500">{p.label}</span>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card-dark p-4"><div className="text-sm text-navy-100">الإيرادات (قبل الضريبة)</div><div className="stat-value text-white">{formatSAR(r.revenue)}</div><div className="text-xs font-semibold text-gold-300">{r.creditNotes ? `بعد خصم إشعارات دائنة ${formatSAR(r.creditNotes)}` : "فواتير صادرة"}</div><Delta now={r.revenue} before={b.revenue} /></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">المصروفات</div><div className="stat-value text-white">{formatSAR(r.totalExpenses)}</div><div className="text-xs font-semibold text-gold-300">تشغيلية + رواتب + مشتريات</div><Delta now={r.totalExpenses} before={b.totalExpenses} goodUp={false} /></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">صافي الربح</div><div className={`stat-value ${r.profit < 0 ? "text-rose-300" : "text-white"}`}>{formatSAR(r.profit)}</div><div className="text-xs font-semibold text-gold-300">{margin != null ? `هامش ${margin}%` : "—"}</div><Delta now={r.profit} before={b.profit} /></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">المحصّل نقداً</div><div className="stat-value text-white">{formatSAR(r.collected)}</div><div className="text-xs font-semibold text-gold-300">شامل الضريبة</div><Delta now={r.collected} before={b.collected} /></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">قائمة الدخل — {p.label}</h2>
          <div className="overflow-x-auto"><table className="table text-sm">
            <thead><tr><th></th><th>{p.label}</th><th className="text-neutral-500">{pp.label}</th></tr></thead>
            <tbody>
              <tr className="font-semibold"><td>الإيرادات من الخدمات</td><td className="whitespace-nowrap">{formatSAR(r.revenue)}</td><td className="whitespace-nowrap text-neutral-500">{formatSAR(b.revenue)}</td></tr>
              {r.expenseLines.map((l) => <tr key={l.label}><td className="pr-6">{l.label}{l.auto && <span className="mr-1 text-[11px] text-neutral-400">(تلقائي)</span>}</td><td className="whitespace-nowrap text-rose-700">({formatSAR(l.value)})</td><td className="whitespace-nowrap text-neutral-500">{prevLine.has(l.label) ? `(${formatSAR(prevLine.get(l.label)!)})` : "—"}</td></tr>)}
              {b.expenseLines.filter((l) => !r.expenseLines.some((x) => x.label === l.label)).map((l) => <tr key={`p-${l.label}`}><td className="pr-6">{l.label}</td><td>—</td><td className="whitespace-nowrap text-neutral-500">({formatSAR(l.value)})</td></tr>)}
              {r.expenseLines.length === 0 && b.expenseLines.length === 0 && <tr><td className="pr-6 text-neutral-400">لا مصروفات مسجلة</td><td></td><td></td></tr>}
              <tr className="font-semibold"><td>إجمالي المصروفات</td><td className="whitespace-nowrap text-rose-700">({formatSAR(r.totalExpenses)})</td><td className="whitespace-nowrap text-neutral-500">({formatSAR(b.totalExpenses)})</td></tr>
              <tr className="text-base font-bold"><td>صافي الربح</td><td className={`whitespace-nowrap ${r.profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatSAR(r.profit)}</td><td className="whitespace-nowrap text-neutral-500">{formatSAR(b.profit)}</td></tr>
            </tbody>
          </table></div>
          <p className="mt-2 text-xs text-neutral-500">المصروفات التشغيلية بعد استبعاد ضريبة المدخلات القابلة للخصم. الرسوم الحكومية المدفوعة عن العملاء ليست مصروفاً ولا إيراداً.</p>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 font-semibold">ضريبة القيمة المضافة — {p.year}</h2>
          <div className="overflow-x-auto"><table className="table text-sm">
            <thead><tr><th>الربع</th><th>المبيعات الخاضعة</th><th>ضريبة المخرجات</th><th>ضريبة المدخلات</th><th>الصافي المستحق</th></tr></thead>
            <tbody>
              {r.vat.map((v) => (
                <tr key={v.q}><td>الربع {v.q}</td><td className="whitespace-nowrap">{formatSAR(v.sales)}</td><td className="whitespace-nowrap">{formatSAR(v.output)}</td><td className="whitespace-nowrap">{formatSAR(v.input)}</td><td className={`whitespace-nowrap font-bold ${v.net < 0 ? "text-emerald-700" : ""}`}>{formatSAR(v.net)}</td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="mt-2 text-xs text-neutral-500">ملخص مساعد لإعداد الإقرار الربعي؛ ضريبة المدخلات تشمل المصروفات المسجلة بفاتورة ضريبية فقط (المشتريات غير مفصولة الضريبة لا تدخل). راجعه مع المحاسب قبل التقديم.</p>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="mb-4 font-semibold">الاتجاه الشهري — {p.year}</h2>
        <div className="relative overflow-x-auto">
          <table className="table min-w-[760px] text-sm">
            <thead><tr><th>الشهر</th><th className="w-1/3">الإيرادات / المصروفات</th><th>الإيرادات</th><th>المحصّل</th><th>المصروفات</th><th>الربح</th></tr></thead>
            <tbody>
              {r.months.map((m) => (
                <tr key={m.m}>
                  <td>{monthName(m.m)}</td>
                  <td>
                    <div className="space-y-1" aria-hidden="true">
                      <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(Math.max(m.revenue, 0) / max) * 100}%` }} />
                      <div className="h-2 rounded-full bg-rose-400" style={{ width: `${(m.expenses / max) * 100}%` }} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap">{m.revenue ? formatSAR(m.revenue) : "—"}</td>
                  <td className="whitespace-nowrap">{m.collected ? formatSAR(m.collected) : "—"}</td>
                  <td className="whitespace-nowrap">{m.expenses ? formatSAR(m.expenses) : "—"}</td>
                  <td className={`whitespace-nowrap font-semibold ${m.profit < 0 ? "text-rose-700" : ""}`}>{m.revenue || m.expenses ? formatSAR(m.profit) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 flex gap-4 text-xs text-neutral-500"><span><span className="inline-block size-2 rounded-full bg-emerald-500" /> الإيرادات</span><span><span className="inline-block size-2 rounded-full bg-rose-400" /> المصروفات</span></p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">أكبر العملاء — {p.label}</h2>
          {r.topClients.length === 0 ? <p className="text-sm text-neutral-500">لا فواتير في الفترة.</p> : (
            <table className="table text-sm"><thead><tr><th>العميل</th><th>الفواتير</th><th>الإيراد</th></tr></thead>
              <tbody>{r.topClients.map((c) => <tr key={c.id}><td><Link href={`/accounts/statements/${c.id}`} className="link">{c.name}</Link></td><td>{c.count}</td><td className="whitespace-nowrap font-semibold">{formatSAR(c.value)}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">الإيراد حسب الخدمة — {p.label}</h2>
          {r.topServices.length === 0 ? <p className="text-sm text-neutral-500">لا فواتير في الفترة.</p> : (
            <table className="table text-sm"><thead><tr><th>الخدمة</th><th>الإيراد</th></tr></thead>
              <tbody>{r.topServices.map((s) => <tr key={s.name}><td>{s.name}</td><td className="whitespace-nowrap font-semibold">{formatSAR(s.value)}</td></tr>)}</tbody></table>
          )}
        </div>
      </div>
    </div>
  );
}
