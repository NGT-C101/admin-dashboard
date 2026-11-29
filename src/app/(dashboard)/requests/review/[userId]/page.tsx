import Link from "next/link";
import { notFound } from "next/navigation";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import { Stars } from "@/components/TxExtras";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { PERIODS, periodStart } from "@/lib/tx-list";
import { RATING_LABELS, isManagerOf, visibleTxWhere } from "@/lib/transactions";

export const metadata = { title: "مراجعة معاملات موظف" };

const EXT_LABELS = { PENDING: "بانتظار القرار", APPROVED: "موافق عليه", REJECTED: "مرفوض" } as const;
const EXT_STYLES = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;

export default async function EmployeeTxReview({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  const { userId } = await params;
  const { p } = await searchParams;
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, employee: { select: { jobTitle: true } } } });
  if (!target || !(await isManagerOf(db, user, target.id))) notFound();
  const start = periodStart(p);
  const vis = visibleTxWhere(user);

  const [openTx, warnings, extensions, ratings, done] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [vis, { assigneeId: target.id, stage: { kind: "OPEN" } }] }, include: TX_INCLUDE,
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    db.transactionEvent.findMany({
      where: { type: "WARNING", targetUserId: target.id, createdAt: { gte: start }, transaction: vis },
      orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } }, transaction: { select: { id: true, number: true, title: true } } },
    }),
    db.extensionRequest.findMany({
      where: { requestedById: target.id, createdAt: { gte: start }, transaction: vis },
      orderBy: { createdAt: "desc" }, include: { transaction: { select: { id: true, number: true, title: true } }, decidedBy: { select: { name: true } } },
    }),
    db.txRating.findMany({
      where: { userId: target.id, updatedAt: { gte: start }, transaction: vis },
      orderBy: { updatedAt: "desc" }, include: { ratedBy: { select: { name: true } }, transaction: { select: { id: true, number: true, title: true } } },
    }),
    db.transaction.findMany({
      where: { AND: [vis, { assigneeId: target.id, stage: { kind: "DONE" }, events: { some: { createdAt: { gte: start }, stage: { kind: "DONE" } } } }] },
      include: TX_INCLUDE, orderBy: { updatedAt: "desc" }, take: 50,
    }),
  ]);
  const overdue = openTx.filter((t) => t.dueDate && t.dueDate < new Date()).length;
  const avg = ratings.length ? ratings.reduce((s, r) => s + r.score, 0) / ratings.length : null;
  const q = p ? `?p=${p}` : "";
  const kpis: [string, React.ReactNode, string?][] = [
    ["جارية", openTx.length], ["متأخرة", overdue, overdue ? "text-rose-300" : undefined], ["أُنجزت خلال الفترة", done.length],
    ["لفت نظر", warnings.length, warnings.length ? "text-rose-300" : undefined], ["طلبات تأجيل", extensions.length],
    ["متوسط التقييم", avg ? avg.toFixed(1) : "—"],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={target.name} crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مراجعة الموظفين", href: `/requests/review${q}` }, { label: target.name }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => (
          <Link key={k} href={k === "30" ? `/requests/review/${target.id}` : `/requests/review/${target.id}?p=${k}`}
            className={`rounded-full px-3 py-1.5 text-sm border ${(p ?? "30") === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
        ))}
        {target.employee?.jobTitle && <span className="text-sm text-navy-200">{target.employee.jobTitle}</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map(([label, v, cls]) => (
          <div key={label} className="card-dark p-4">
            <div className={`stat-value text-2xl ${cls ?? "text-white"}`}>{v}</div>
            <div className="text-xs text-navy-200">{label}</div>
          </div>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">المعاملات الجارية</h2>
        <TransactionsTable transactions={openTx} showCompany />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">لفت النظر</h2>
        <div className="card divide-y divide-neutral-100">
          {warnings.length === 0 && <p className="p-5 text-sm text-neutral-500">لا توجد حالات لفت نظر خلال الفترة.</p>}
          {warnings.map((w) => (
            <div key={w.id} className="p-4 text-sm">
              <Link href={`/requests/all/${w.transaction.id}`} className="link" dir="ltr">{txNumber(w.transaction.number)}</Link> — {w.transaction.title}
              <p className="mt-1 rounded-lg bg-rose-50 p-2 text-rose-800 whitespace-pre-line">{w.note}</p>
              <p className="mt-1 text-xs text-neutral-500">{w.user.name} · {formatDateTime(w.createdAt)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">طلبات التأجيل</h2>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>المعاملة</th><th>من</th><th>إلى</th><th>السبب</th><th>القرار</th><th>التاريخ</th></tr></thead>
            <tbody>
              {extensions.map((e) => (
                <tr key={e.id}>
                  <td><Link href={`/requests/all/${e.transaction.id}`} className="link" dir="ltr">{txNumber(e.transaction.number)}</Link><div className="text-xs text-neutral-500">{e.transaction.title}</div></td>
                  <td className="whitespace-nowrap">{formatDate(e.currentDue)}</td>
                  <td className="whitespace-nowrap">{formatDate(e.requestedDue)}</td>
                  <td className="max-w-80">{e.reason}</td>
                  <td><Badge className={EXT_STYLES[e.status]}>{EXT_LABELS[e.status]}</Badge>{e.decidedBy && <div className="text-xs text-neutral-500">{e.decidedBy.name}</div>}</td>
                  <td className="whitespace-nowrap">{formatDate(e.createdAt)}</td>
                </tr>
              ))}
              {extensions.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-neutral-500">لا توجد طلبات تأجيل خلال الفترة</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">التقييمات</h2>
        <div className="card divide-y divide-neutral-100">
          {ratings.length === 0 && <p className="p-5 text-sm text-neutral-500">لا توجد تقييمات خلال الفترة.</p>}
          {ratings.map((r) => (
            <div key={r.id} className="p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Stars score={r.score} /> <b>{RATING_LABELS[r.score]}</b> —
                <Link href={`/requests/all/${r.transaction.id}`} className="link" dir="ltr">{txNumber(r.transaction.number)}</Link> {r.transaction.title}
              </div>
              {r.note && <p className="mt-1 whitespace-pre-line text-neutral-700">{r.note}</p>}
              <p className="mt-1 text-xs text-neutral-500">{r.ratedBy.name} · {formatDate(r.updatedAt)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">المعاملات المنجزة خلال الفترة</h2>
        <TransactionsTable transactions={done} showCompany />
      </section>
    </div>
  );
}
