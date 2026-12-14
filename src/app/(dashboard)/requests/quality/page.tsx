// تقرير بوابة الجودة: نسبة الاعتماد من أول مراجعة، والإرجاعات، وأكثر المعايير إخفاقاً، وأداء كل موظف، والطلبات المعلقة
import Link from "next/link";
import { CheckCircle2, Clock, RotateCcw, ShieldCheck } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime, txNumber } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { GATE } from "@/lib/tx-gate";
import { PERIODS, periodStart } from "@/lib/tx-list";

export const metadata = { title: "تقرير بوابة الجودة" };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

export default async function QualityReportPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  const { p = "90" } = await searchParams;
  const start = periodStart(p);
  const scope = { transaction: visibleTxWhere(user) };
  const [decided, pending] = await Promise.all([
    db.txReview.findMany({
      where: { ...scope, decidedAt: { gte: start } }, orderBy: { createdAt: "asc" },
      select: { transactionId: true, approved: true, checks: true, transaction: { select: { assignee: { select: { id: true, name: true } } } } },
    }),
    db.txReview.findMany({
      where: { ...scope, approved: null }, orderBy: { createdAt: "asc" },
      select: { id: true, createdAt: true, requestedBy: { select: { name: true } }, transaction: { select: { id: true, number: true, title: true } } },
    }),
  ]);
  const approved = decided.filter((r) => r.approved).length;
  const returned = decided.length - approved;
  // أول قرار لكل معاملة في الفترة: هل اعتُمدت من أول مرة؟
  const first = new Map<string, boolean>();
  for (const r of decided) if (!first.has(r.transactionId)) first.set(r.transactionId, !!r.approved);
  const firstPass = [...first.values()].filter(Boolean).length;
  // إخفاق المعايير في الإرجاعات
  const rejects = decided.filter((r) => !r.approved);
  const fails = GATE.map((g) => ({ ...g, n: rejects.filter((r) => !r.checks.includes(g.key)).length })).sort((a, b) => b.n - a.n);
  const maxFail = Math.max(1, ...fails.map((f) => f.n));
  // حسب الموظف المسؤول
  const people = new Map<string, { name: string; n: number; ok: number; back: number }>();
  for (const r of decided) {
    const a = r.transaction.assignee; const k = a?.id ?? "-";
    const x = people.get(k) ?? { name: a?.name ?? "بلا مسؤول", n: 0, ok: 0, back: 0 };
    x.n++; if (r.approved) x.ok++; else x.back++;
    people.set(k, x);
  }
  const rows = [...people.values()].sort((a, b) => b.n - a.n);
  const fp = pct(firstPass, first.size);

  return (
    <div className="space-y-6">
      <PageHeader title="تقرير بوابة الجودة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "بوابة الجودة" }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => (
          <Link key={k} href={`/requests/quality?p=${k}`}
            className={`rounded-full border px-3 py-1.5 text-sm ${p === k ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
        ))}
        <span className="text-xs text-navy-200">قرارات المراجعة خلال الفترة · الطلبات المعلقة الآن</span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="قرارات المراجعة" value={decided.length} icon={ShieldCheck} />
        <Kpi label="اعتماد من أول مراجعة" value={fp === null ? "—" : `${fp}%`} icon={CheckCircle2} hint={`${firstPass} من ${first.size} معاملة`} />
        <Kpi label="إرجاعات للتصحيح" value={returned} icon={RotateCcw} tone={returned ? "text-amber-300" : "text-white"} />
        <Kpi label="بانتظار المراجعة" value={pending.length} icon={Clock} tone={pending.length ? "text-amber-300" : "text-white"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="card p-5">
          <h2 className="font-semibold">أكثر المعايير إخفاقاً في الإرجاعات</h2>
          {rejects.length === 0 ? <p className="mt-2 text-sm text-neutral-500">لا إرجاعات في الفترة.</p> : (
            <ul className="mt-3 space-y-2.5">
              {fails.map((f) => (
                <li key={f.key} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className="truncate">{f.label}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-neutral-100" aria-hidden="true">
                    <span className="block h-full rounded-e-full bg-[#338ced]" style={{ width: `${(f.n / maxFail) * 100}%` }} />
                  </span>
                  <span className="nx-num text-end">{f.n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card overflow-x-auto">
          <h2 className="p-4 pb-2 font-semibold">حسب الموظف المسؤول</h2>
          {rows.length === 0 ? <p className="px-4 pb-4 text-sm text-neutral-500">لا قرارات في الفترة.</p> : (
            <table className="table">
              <thead><tr><th>الموظف</th><th>قرارات</th><th>اعتماد</th><th>إرجاع</th><th>نسبة الاعتماد</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.name}><td className="font-medium">{r.name}</td><td>{r.n}</td><td>{r.ok}</td><td className={r.back ? "text-amber-600" : ""}>{r.back}</td><td>{pct(r.ok, r.n)}%</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">طلبات بانتظار المراجعة</h2>
        {pending.length === 0 ? <p className="px-4 pb-4 text-sm text-neutral-500">لا توجد طلبات معلقة.</p> : (
          <table className="table">
            <thead><tr><th>المعاملة</th><th>طلبها</th><th>منذ</th></tr></thead>
            <tbody>
              {pending.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/requests/all/${r.transaction.id}?tab=quality`} className="link"><span dir="ltr">{txNumber(r.transaction.number)}</span></Link> {r.transaction.title}</td>
                  <td>{r.requestedBy.name}</td><td className="tabular-nums">{formatDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
