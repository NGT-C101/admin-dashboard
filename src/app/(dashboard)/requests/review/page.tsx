import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import PageHeader from "@/components/ui/PageHeader";
import { Stars } from "@/components/TxExtras";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { PERIODS, periodStart } from "@/lib/tx-list";

export const metadata = { title: "مراجعة معاملات الموظفين" };


// لوحة المدير: أداء كل موظف في المعاملات (الإدارة الكاملة للجميع، والمدير المباشر لفريقه)
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  const { p } = await searchParams;
  const all = can(user, "requests", "MANAGE");
  if (!all && !user.employeeId) redirect("/requests/all");
  const scope: Prisma.UserWhereInput = all ? {} : { employee: { managerId: user.employeeId } };
  const people = await db.user.findMany({
    where: { ...scope, OR: [{ active: true }, { assignedTransactions: { some: { stage: { kind: "OPEN" } } } }] },
    orderBy: { name: "asc" }, select: { id: true, name: true, active: true, employee: { select: { jobTitle: true } } },
  });
  if (!all && people.length === 0) redirect("/requests/all");
  const ids = people.map((x) => x.id);
  const start = periodStart(p);
  const now = new Date();

  const [open, overdue, waiting, warnings, extensions, ratings, doneEvents] = await Promise.all([
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "OPEN" } }, _count: true }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "OPEN" }, dueDate: { lt: now }, waitingSince: null }, _count: true }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "OPEN" }, acceptedAt: null }, _count: true }),
    db.transactionEvent.groupBy({ by: ["targetUserId"], where: { type: "WARNING", targetUserId: { in: ids }, createdAt: { gte: start } }, _count: true }),
    db.extensionRequest.groupBy({ by: ["requestedById"], where: { requestedById: { in: ids }, createdAt: { gte: start } }, _count: true }),
    db.txRating.groupBy({ by: ["userId"], where: { userId: { in: ids }, updatedAt: { gte: start } }, _avg: { score: true }, _count: true }),
    db.transactionEvent.findMany({
      where: { createdAt: { gte: start }, stage: { kind: "DONE" }, transaction: { assigneeId: { in: ids } } },
      select: { transactionId: true, transaction: { select: { assigneeId: true } } },
    }),
  ]);
  const map = <T,>(rows: T[], key: (r: T) => string | null, val: (r: T) => number) => new Map(rows.map((r) => [key(r) ?? "", val(r)]));
  const mOpen = map(open, (r) => r.assigneeId, (r) => r._count);
  const mOver = map(overdue, (r) => r.assigneeId, (r) => r._count);
  const mWait = map(waiting, (r) => r.assigneeId, (r) => r._count);
  const mWarn = map(warnings, (r) => r.targetUserId, (r) => r._count);
  const mExt = map(extensions, (r) => r.requestedById, (r) => r._count);
  const mRate = new Map(ratings.map((r) => [r.userId, { avg: r._avg.score ?? 0, n: r._count }]));
  const mDone = new Map<string, Set<string>>();
  for (const e of doneEvents) {
    const a = e.transaction.assigneeId!;
    if (!mDone.has(a)) mDone.set(a, new Set());
    mDone.get(a)!.add(e.transactionId);
  }
  const rows = people.map((x) => ({ ...x, open: mOpen.get(x.id) ?? 0, overdue: mOver.get(x.id) ?? 0, waiting: mWait.get(x.id) ?? 0,
    warn: mWarn.get(x.id) ?? 0, ext: mExt.get(x.id) ?? 0, rate: mRate.get(x.id), done: mDone.get(x.id)?.size ?? 0 }))
    .filter((r) => r.active || r.open > 0)
    .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, "ar"));
  const cell = (n: number, bad?: boolean) => <span className={n > 0 && bad ? "font-semibold text-rose-600" : n === 0 ? "text-neutral-400" : ""}>{n}</span>;

  return (
    <div className="space-y-6">
      <PageHeader title="مراجعة معاملات الموظفين" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مراجعة الموظفين" }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => (
          <Link key={k} href={k === "30" ? "/requests/review" : `/requests/review?p=${k}`}
            className={`rounded-full px-3 py-1.5 text-sm border ${(p ?? "30") === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
        ))}
        <span className="text-xs text-navy-200">{all ? "كل الموظفين" : "فريقك المباشر"} · الجارية والمتأخرة الآن، والباقي خلال الفترة</span>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>الموظف</th><th>جارية</th><th>متأخرة</th><th>بانتظار الاستلام</th><th>أُنجزت</th>
              <th>لفت نظر</th><th>طلبات تأجيل</th><th>متوسط التقييم</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/requests/review/${r.id}${p ? `?p=${p}` : ""}`} className="link font-medium">{r.name}</Link>
                  <div className="text-xs text-neutral-500">{r.employee?.jobTitle ?? ""}{r.active ? "" : " (حساب موقوف)"}</div>
                </td>
                <td>{cell(r.open)}</td>
                <td>{cell(r.overdue, true)}</td>
                <td>{cell(r.waiting, true)}</td>
                <td>{cell(r.done)}</td>
                <td>{cell(r.warn, true)}</td>
                <td>{cell(r.ext)}</td>
                <td>{r.rate ? <span className="inline-flex items-center gap-1.5"><Stars score={Math.round(r.rate.avg)} /><span className="text-xs text-neutral-500 tabular-nums">{r.rate.avg.toFixed(1)} ({r.rate.n})</span></span> : <span className="text-neutral-400">—</span>}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-neutral-500">لا يوجد موظفون</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
