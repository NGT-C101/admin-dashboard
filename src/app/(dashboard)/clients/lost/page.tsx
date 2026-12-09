import Link from "next/link";
import { Archive, RotateCcw, UserMinus } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { clientStats } from "@/lib/crm-data";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { DAY_MS } from "@/lib/time";

export const metadata = { title: "العملاء المتوقفون والاسترجاع" };
const int = (n: number) => Math.round(n).toLocaleString("en-US");

export default async function LostPage() {
  const user = await requireSection("clients");
  const year = new Date(Date.now() - 365 * DAY_MS);
  const [lost, wonBack, archived] = await Promise.all([
    db.client.findMany({ where: { status: "INACTIVE", archivedAt: null }, select: { id: true, name: true, status: true, createdAt: true, phone: true, lostReason: true, lostNote: true, lostAt: true, accountManager: { select: { name: true } } }, orderBy: { lostAt: { sort: "desc", nulls: "last" } } }),
    db.client.findMany({ where: { wonBackAt: { gte: year } }, select: { id: true, name: true, wonBackAt: true, lostReason: true } , orderBy: { wonBackAt: "desc" } }),
    db.client.count({ where: { archivedAt: { not: null } } }),
  ]);
  const stats = await clientStats(lost);
  // أسباب التوقف خلال آخر 12 شهراً (بما فيها من استُرجع)
  const reasonsRows = await db.client.groupBy({ by: ["lostReason"], where: { lostAt: { gte: year } }, _count: true });
  const reasons = reasonsRows.map((r) => ({ reason: r.lostReason ?? "غير محدد", n: r._count })).sort((a, b) => b.n - a.n);
  const totalR = reasons.reduce((s, r) => s + r.n, 0);
  // قائمة الاسترجاع: الأعلى قيمة أولاً
  const rows = lost.map((c) => ({ ...c, fees: stats.get(c.id)?.fees ?? 0, last: stats.get(c.id)?.lastActivity ?? null })).sort((a, b) => b.fees - a.fees);

  return (
    <div className="space-y-6">
      <PageHeader title="العملاء المتوقفون والاسترجاع" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "تحليلات العملاء", href: "/clients/analytics" }, { label: "المتوقفون والاسترجاع" }]}
        actions={can(user, "clients", "EDIT") ? <Link href="/clients/messages?run=1&status=INACTIVE" className="btn-secondary !py-1.5">رسالة استرجاع للمتوقفين</Link> : undefined} />
      <p className="text-sm text-navy-100">يُطلب سبب التوقف عند تغيير حالة العميل إلى «متوقف»، وتُسجَّل عودته إلى «نشط» استرجاعاً. القائمة مرتّبة بإجمالي أتعاب العميل التاريخية ليبدأ الفريق بالأعلى قيمة.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="عملاء متوقفون" value={lost.length} icon={UserMinus} tone="text-rose-300" />
        <Kpi label="استُرجعوا خلال سنة" value={wonBack.length} icon={RotateCcw} tone="text-emerald-300" />
        <Kpi label="أتعاب المتوقفين التاريخية (ر.س)" value={int(rows.reduce((s, r) => s + r.fees, 0))} icon={UserMinus} />
        <Kpi label="مؤرشفون" value={archived} icon={Archive} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [&>*]:min-w-0">
        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">أسباب التوقف (آخر 12 شهراً)</h2>
          {reasons.length === 0 ? <p className="text-sm text-neutral-500">لم يُسجَّل توقف عملاء خلال السنة.</p> : (
            <ul className="space-y-2.5 text-sm">
              {reasons.map((r) => (
                <li key={r.reason} className="space-y-1">
                  <div className="flex justify-between gap-2"><span>{r.reason}</span><span className="tabular-nums text-neutral-500">{r.n} ({Math.round((r.n / totalR) * 100)}%)</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full bg-rose-500" style={{ width: `${(r.n / reasons[0].n) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
          {wonBack.length > 0 && (
            <div className="border-t border-neutral-100 pt-3">
              <h3 className="mb-2 text-sm font-semibold">استُرجعوا مؤخراً</h3>
              <ul className="space-y-1 text-sm">
                {wonBack.slice(0, 8).map((c) => <li key={c.id} className="flex justify-between gap-2"><Link href={`/clients/directory/${c.id}`} className="link">{c.name}</Link><span className="text-xs text-neutral-500">{formatDate(c.wonBackAt)}</span></li>)}
              </ul>
            </div>
          )}
        </section>

        <section className="card overflow-x-auto p-0">
          <h2 className="p-5 pb-2 font-semibold">قائمة الاسترجاع</h2>
          {rows.length === 0 ? <p className="p-5 pt-0 text-sm text-neutral-500">لا يوجد عملاء متوقفون ✅</p> : (
            <table className="table min-w-[640px]">
              <thead><tr><th>العميل</th><th>السبب</th><th>توقف في</th><th>آخر نشاط</th><th>الأتعاب التاريخية</th><th>مدير الحساب</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/clients/directory/${c.id}`} className="link font-medium">{c.name}</Link></td>
                    <td>{c.lostReason ?? <span className="text-neutral-400">غير محدد</span>}{c.lostNote && <span className="block text-xs text-neutral-500">{c.lostNote}</span>}</td>
                    <td>{formatDate(c.lostAt)}</td>
                    <td>{formatDate(c.last)}</td>
                    <td dir="ltr" className="text-right tabular-nums">{formatSAR(c.fees)}</td>
                    <td>{c.accountManager?.name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
