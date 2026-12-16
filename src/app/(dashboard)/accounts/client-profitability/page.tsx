// ربحية العملاء (للحسابات فقط): الإيراد قبل الضريبة مقابل تكاليف خدمة كل عميل
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { clientProfits } from "@/lib/client-profit";
import { monthName, parsePeriod } from "@/lib/finance-report";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "ربحية العملاء" };

export default async function ClientProfitabilityPage({ searchParams }: { searchParams: Promise<{ year?: string; period?: string; sort?: string }> }) {
  await requireSection("accounts");
  const sp = await searchParams;
  const today = riyadhToday();
  const p = parsePeriod(sp.year, sp.period, today);
  const all = await clientProfits(p.start, p.end);
  const rows = sp.sort === "loss" ? [...all].sort((a, b) => a.profit - b.profit) : sp.sort === "margin" ? [...all].sort((a, b) => (a.margin ?? 999) - (b.margin ?? 999)) : all;
  const tot = all.reduce((a, r) => ({ revenue: a.revenue + r.revenue, costs: a.costs + r.costs, profit: a.profit + r.profit }), { revenue: 0, costs: 0, profit: 0 });
  const losing = all.filter((r) => r.profit < 0).length;
  const years = Array.from({ length: 4 }, (_, i) => today.getUTCFullYear() - i);
  const q = (sort: string) => `?${new URLSearchParams({ year: String(p.year), period: p.key, sort })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="ربحية العملاء" crumbs={[{ label: "الحسابات" }, { label: "ربحية العملاء" }]} />
      <form className="flex flex-wrap items-end gap-2">
        <select name="year" defaultValue={p.year} className="input w-auto" aria-label="السنة">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <select name="period" defaultValue={p.key} className="input w-auto" aria-label="الفترة">
          <option value="year">السنة كاملة</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={`q${n}`}>الربع {n}</option>)}
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={`m${m + 1}`}>{monthName(m)}</option>)}
        </select>
        {sp.sort && <input type="hidden" name="sort" value={sp.sort} />}
        <button className="btn-secondary">عرض</button>
        <span className="text-sm text-navy-100">{p.label}</span>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-dark p-4"><div className="text-sm text-navy-100">الإيراد (قبل الضريبة)</div><div className="stat-value text-white">{formatSAR(tot.revenue)}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">تكلفة خدمة العملاء</div><div className="stat-value text-white">{formatSAR(tot.costs)}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">صافي ربح العملاء</div><div className={`stat-value ${tot.profit < 0 ? "text-rose-300" : "text-white"}`}>{formatSAR(tot.profit)}</div><div className="text-xs font-semibold text-gold-300">{tot.revenue > 0 ? `هامش ${Math.round((tot.profit / tot.revenue) * 100)}%` : "—"}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">عملاء بخسارة</div><div className={`stat-value ${losing ? "text-rose-300" : "text-white"}`}>{losing}</div><div className="text-xs font-semibold text-gold-300">من {all.length} عميل</div></div>
      </div>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="ترتيب">
        {[["", "الأعلى ربحاً"], ["loss", "الأكثر خسارة"], ["margin", "الأقل هامشاً"]].map(([k, l]) => (
          <Link key={k} href={q(k)} aria-current={(sp.sort ?? "") === k ? "page" : undefined}
            className={`rounded-full border px-3 py-1.5 ${(sp.sort ?? "") === k ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
        ))}
      </nav>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[980px]">
          <thead><tr><th>العميل</th><th>المعاملات</th><th>الإيراد</th><th>المحصّل</th><th>الإسناد والرسوم</th><th>مصروفات المعاملات</th><th>وقت الفريق</th><th>صافي الربح</th><th>الهامش</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-neutral-500">لا فواتير ولا معاملات في الفترة</td></tr>}
            {rows.map((r) => (
              <tr key={r.clientId}>
                <td><Link href={`/clients/directory/${r.clientId}?tab=finance`} className="link">{r.name}</Link></td>
                <td className="tabular-nums">{r.txCount}</td>
                <td className="whitespace-nowrap">{formatSAR(r.revenue)}</td>
                <td className="whitespace-nowrap">{formatSAR(r.collected)}{r.outstanding > 0.005 && <div className="text-xs text-amber-700">متبقٍ {formatSAR(r.outstanding)}</div>}</td>
                <td className="whitespace-nowrap">{formatSAR(r.external + r.unreimbursed)}</td>
                <td className="whitespace-nowrap">{formatSAR(r.expenses)}</td>
                <td className="whitespace-nowrap">{formatSAR(r.staff)}<div className="text-xs text-neutral-500">{r.hours} ساعة</div></td>
                <td className={`whitespace-nowrap font-semibold ${r.profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatSAR(r.profit)}</td>
                <td className={`tabular-nums ${r.margin !== null && r.margin < 0 ? "font-bold text-rose-700" : ""}`}>{r.margin === null ? "—" : `${r.margin}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-navy-100">الإيراد = الفواتير الصادرة في الفترة قبل الضريبة (بعد الإشعارات الدائنة والمدينة). التكاليف لمعاملات العميل التي بدأت في الفترة: الإسناد الخارجي، الرسوم الحكومية التي دفعها المكتب ولم تُسترد، المصروفات المسجلة على المعاملة (دون ضريبة المدخلات)، ووقت الفريق المسجل بسعر الساعة الموحد. تظهر هذه الصفحة لقسم الحسابات فقط.</p>
    </div>
  );
}
