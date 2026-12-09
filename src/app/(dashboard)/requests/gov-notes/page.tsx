import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { PERIODS, periodStart } from "@/lib/tx-list";
import { visibleTxWhere } from "@/lib/transactions";
import { GOV_NOTE_KIND_LABELS, GOV_NOTE_KIND_STYLES } from "@/lib/tx-workflow";

export const metadata = { title: "ملاحظات الجهات ورفضها" };

// تقرير ملاحظات الجهات الحكومية: أين نُرفض، ولماذا، وأي المعاملات أُعيد تقديمها أكثر
export default async function GovNotesPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  const { p } = await searchParams;
  const since = periodStart(p);
  const notes = await db.txGovNote.findMany({
    where: { createdAt: { gte: since }, transaction: visibleTxWhere(user) },
    orderBy: { createdAt: "desc" },
    include: {
      createdBy: { select: { name: true } },
      transaction: { select: { id: true, number: true, title: true, govEntity: { select: { id: true, name: true } }, serviceType: { select: { name: true } }, company: { select: { name: true } } } },
    },
  });

  const entityMap = new Map<string, { name: string; REJECTED: number; INCOMPLETE: number; NOTE: number; total: number }>();
  const reasonMap = new Map<string, number>();
  const txMap = new Map<string, { tx: (typeof notes)[number]["transaction"]; n: number; open: number }>();
  for (const n of notes) {
    const e = n.transaction.govEntity;
    const key = e?.id ?? "-";
    const row = entityMap.get(key) ?? { name: e?.name ?? "بدون جهة", REJECTED: 0, INCOMPLETE: 0, NOTE: 0, total: 0 };
    row[n.kind]++; row.total++;
    entityMap.set(key, row);
    const r = n.reason.trim();
    reasonMap.set(r, (reasonMap.get(r) ?? 0) + 1);
    const t = txMap.get(n.transaction.id) ?? { tx: n.transaction, n: 0, open: 0 };
    t.n++; if (!n.resolvedAt) t.open++;
    txMap.set(n.transaction.id, t);
  }
  const entities = [...entityMap.values()].sort((a, b) => b.total - a.total);
  const reasons = [...reasonMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const repeated = [...txMap.values()].filter((t) => t.n >= 2).sort((a, b) => b.n - a.n).slice(0, 15);
  const open = notes.filter((n) => !n.resolvedAt);
  const rejected = notes.filter((n) => n.kind === "REJECTED").length;
  const topMax = reasons[0]?.[1] ?? 1;

  return (
    <div className="space-y-6">
      <PageHeader title="ملاحظات الجهات ورفضها" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "ملاحظات الجهات" }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => (
          <Link key={k} href={k === "30" ? "/requests/gov-notes" : `/requests/gov-notes?p=${k}`}
            className={`rounded-full px-3 py-1.5 text-sm border ${(p ?? "30") === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="ملاحظات مسجّلة" value={notes.length} />
        <Kpi label="حالات رفض" value={rejected} tone={rejected ? "text-rose-300" : undefined} />
        <Kpi label="لم تُعالَج بعد" value={open.length} tone={open.length ? "text-amber-300" : undefined} />
        <Kpi label="معاملات أُعيد تقديمها" value={repeated.length} hint="عليها ملاحظتان فأكثر" />
      </div>

      {notes.length === 0 ? (
        <p className="card p-6 text-sm text-neutral-500">لا توجد ملاحظات مسجّلة من الجهات خلال هذه الفترة. تُسجَّل من صفحة المعاملة في بطاقة «ملاحظات الجهة».</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="card overflow-x-auto">
            <h2 className="p-4 pb-2 font-semibold">حسب الجهة</h2>
            <table className="table">
              <thead><tr><th>الجهة</th><th>رفض</th><th>نواقص</th><th>ملاحظة</th><th>الإجمالي</th></tr></thead>
              <tbody>
                {entities.map((e) => (
                  <tr key={e.name}><td>{e.name}</td><td className="tabular-nums text-rose-700">{e.REJECTED}</td><td className="tabular-nums">{e.INCOMPLETE}</td><td className="tabular-nums">{e.NOTE}</td><td className="tabular-nums font-semibold">{e.total}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card p-4">
            <h2 className="mb-3 font-semibold">أكثر الأسباب تكراراً</h2>
            <ul className="space-y-2">
              {reasons.map(([r, n]) => (
                <li key={r} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="min-w-0 break-words">{r}</span><b className="tabular-nums">{n}</b></div>
                  <div className="mt-1 h-1.5 rounded-full bg-neutral-100"><div className="h-full rounded-full bg-rose-500" style={{ width: `${(n / topMax) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
          {repeated.length > 0 && (
            <div className="card overflow-x-auto lg:col-span-2">
              <h2 className="p-4 pb-2 font-semibold">المعاملات الأكثر إعادة تقديم</h2>
              <table className="table">
                <thead><tr><th>المعاملة</th><th>الجهة / الخدمة</th><th>الملاحظات</th><th>غير معالجة</th></tr></thead>
                <tbody>
                  {repeated.map(({ tx, n, open }) => (
                    <tr key={tx.id}>
                      <td><Link href={`/requests/all/${tx.id}`} className="link">{txNumber(tx.number)}</Link> {tx.title}<div className="text-xs text-neutral-500">{tx.company.name}</div></td>
                      <td className="text-sm">{tx.govEntity?.name ?? "—"}<div className="text-xs text-neutral-500">{tx.serviceType?.name}</div></td>
                      <td className="tabular-nums font-semibold">{n}</td><td className="tabular-nums">{open}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {open.length > 0 && (
            <div className="card overflow-x-auto lg:col-span-2">
              <h2 className="p-4 pb-2 font-semibold">ملاحظات لم تُعالَج بعد</h2>
              <table className="table">
                <thead><tr><th>التاريخ</th><th>المعاملة</th><th>النوع</th><th>السبب</th><th>سجّلها</th></tr></thead>
                <tbody>
                  {open.map((n) => (
                    <tr key={n.id}>
                      <td className="whitespace-nowrap">{formatDate(n.createdAt)}</td>
                      <td><Link href={`/requests/all/${n.transaction.id}`} className="link">{txNumber(n.transaction.number)}</Link><div className="text-xs text-neutral-500">{n.transaction.govEntity?.name}</div></td>
                      <td><Badge className={GOV_NOTE_KIND_STYLES[n.kind]}>{GOV_NOTE_KIND_LABELS[n.kind]}</Badge></td>
                      <td className="text-sm">{n.reason}</td>
                      <td className="text-sm">{n.createdBy.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
