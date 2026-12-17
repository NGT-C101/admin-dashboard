// صفحة الدفعة: تقدّم المعاملات حسب المرحلة + الجدول مع الإجراءات الجماعية
import Link from "next/link";
import { notFound } from "next/navigation";
import TxBulkBar from "@/components/TxBulkBar";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { batchPath, batchPercent } from "@/lib/tx-batch";

export const metadata = { title: "دفعة معاملات" };

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bulk?: string; bulkSkip?: string; bulkWhy?: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const { bulk, bulkSkip, bulkWhy } = await searchParams;
  const batch = await db.txBatch.findUnique({
    where: { id },
    select: {
      id: true, title: true, createdAt: true,
      company: { select: { id: true, name: true, client: { select: { id: true, name: true } } } },
      serviceType: { select: { name: true } }, createdBy: { select: { name: true } },
    },
  });
  if (!batch) notFound();
  const transactions = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { batchId: batch.id }] },
    include: TX_INCLUDE,
    orderBy: { number: "asc" },
  });
  if (!transactions.length) notFound();

  const now = new Date();
  const p = { total: transactions.length, done: 0, open: 0, canceled: 0, overdue: 0 };
  const byStage = new Map<string, { name: string; n: number; order: number }>();
  for (const t of transactions) {
    const k = t.stage.kind;
    if (k === "DONE") p.done++; else if (k === "CANCELLED") p.canceled++; else p.open++;
    if (k === "OPEN" && !t.waitingSince && t.dueDate && t.dueDate < now) p.overdue++;
    const s = byStage.get(t.stageId) ?? { name: t.stage.name, n: 0, order: t.stage.order };
    s.n++;
    byStage.set(t.stageId, s);
  }
  const pct = batchPercent(p);
  const [stages, users] = await Promise.all([
    db.stage.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.title}
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "الدفعات", href: "/requests/batches" }, { label: batch.title }]}
        subtitle={<>
          <Link href={`/clients/companies/${batch.company.id}`} prefetch={false} className="link">{batch.company.name}</Link> — {batch.company.client.name}
          {batch.serviceType && <> · {batch.serviceType.name}</>} · فتحها {batch.createdBy.name} في {formatDate(batch.createdAt)}
        </>}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "معاملات الدفعة", v: p.total, tone: "text-navy-900" },
          { label: "منجزة", v: p.done, tone: "text-emerald-700" },
          { label: "جارية", v: p.open, tone: "text-navy-900" },
          { label: "متأخرة", v: p.overdue, tone: p.overdue ? "text-red-700" : "text-neutral-500" },
        ].map((k) => (
          <div key={k.label} className="card p-4">
            <div className={`stat-value text-2xl ${k.tone}`}>{k.v}</div>
            <div className="text-sm font-semibold text-neutral-700">{k.label}</div>
          </div>
        ))}
      </div>

      <div className="card space-y-3 p-4">
        <div className="flex items-center gap-3">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدّم الدفعة">
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-bold tabular-nums">{pct}%</span>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="text-neutral-500">حسب المرحلة:</span>
          {[...byStage.values()].sort((a, b) => a.order - b.order).map((s) => (
            <span key={s.name} className="rounded-full bg-neutral-100 px-2.5 py-1 text-neutral-800">{s.name}: <b>{s.n}</b></span>
          ))}
        </div>
      </div>

      {bulk !== undefined && (
        <p role="status" className={`card p-3 text-sm font-semibold ${Number(bulk) ? "text-emerald-700" : "text-amber-800"}`}>
          {Number(bulk) ? `تم تطبيق الإجراء على ${bulk} من المعاملات المحددة.` : "لم يُطبَّق الإجراء على أي معاملة."}
          {Number(bulkSkip) > 0 && ` لم يُطبَّق على ${bulkSkip}.`}
          {bulkWhy && <span className="block font-normal">{bulkWhy}</span>}
        </p>
      )}
      <TxBulkBar stages={stages} users={users} canEdit={can(user, "requests", "EDIT")} canManage={can(user, "requests", "MANAGE")} back="" path={batchPath(batch.id)} />
      <TransactionsTable transactions={transactions} selectForm="tx-bulk" />
    </div>
  );
}
