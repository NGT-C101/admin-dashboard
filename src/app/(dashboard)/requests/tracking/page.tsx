import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { TX_INCLUDE, TxFlowFlags, isOverdue } from "@/components/TransactionsTable";
import { stuckLevel } from "@/lib/tx-workflow";
import { can, requireSection } from "@/lib/auth";
import { BoardDnd, DragCard, DropColumn } from "@/components/BoardDnd";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import Badge from "@/components/ui/Badge";
import { ConfidentialBadge, OverdueBadge } from "@/components/ui/TxFlags";
import { stageColor } from "@/lib/stage-colors";
import { PRIORITY_LABELS, PRIORITY_STYLES, visibleTxWhere } from "@/lib/transactions";

// لوحة متابعة: كل مرحلة عمود، وفيه المعاملات الجارية
export default async function TrackingPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const user = await requireSection("requests");
  const { mine } = await searchParams;

  const stages = await db.stage.findMany({
    where: { kind: "OPEN" },
    orderBy: { order: "asc" },
    include: {
      transactions: {
        where: { ...visibleTxWhere(user), ...(mine && { assigneeId: user.id }) },
        include: TX_INCLUDE,
        orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
      },
    },
  });
  const visible = stages.filter((s) => s.active || s.transactions.length > 0);
  // حد العمل الجاري (WIP) يُقاس على كل معاملات المرحلة لا على الظاهر للمستخدم فقط
  const totals = new Map((await db.transaction.groupBy({ by: ["stageId"], where: { stageId: { in: stages.filter((s) => s.wipLimit).map((s) => s.id) } }, _count: true })).map((g) => [g.stageId, g._count]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="لوحة المتابعة"
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "لوحة المتابعة" }]}
        actions={
          <Link href={mine ? "/requests/tracking" : "/requests/tracking?mine=1"} className="btn-secondary">
            {mine ? "عرض كل المعاملات" : "معاملاتي فقط"}
          </Link>
        }
      />
      <BoardDnd enabled={can(user, "requests", "EDIT")}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {visible.map((s) => (
          <DropColumn key={s.id} stageId={s.id} className="w-64 shrink-0 rounded-xl bg-neutral-200/60 p-3">
            <div className="flex items-center justify-between mb-3 px-1">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: stageColor(s).solid }} />{s.name}</h2>
              {s.wipLimit ? (() => {
                const total = totals.get(s.id) ?? 0;
                const over = total > s.wipLimit, full = total === s.wipLimit;
                return (
                  <span title={`حد العمل الجاري: ${s.wipLimit} معاملة${over ? " — تجاوزت المرحلة حدها، يُفضَّل إنهاء معاملات قبل سحب المزيد" : ""}`}
                    className={`text-xs rounded-full px-2 py-0.5 ${over ? "bg-red-600 text-white font-semibold" : full ? "bg-amber-400 text-navy-950" : "bg-white"}`}>
                    {total} من {s.wipLimit}
                  </span>
                );
              })() : <span className="text-xs rounded-full bg-white px-2 py-0.5">{s.transactions.length}</span>}
            </div>
            <div className="space-y-2">
              {s.transactions.map((t) => (
                <DragCard key={t.id} id={t.id}>
                <Link href={`/requests/all/${t.id}`}
                  style={{ borderRightColor: stageColor(s).solid }}
                  className={`block rounded-lg border-r-4 bg-white p-3 shadow-sm hover:ring-2 hover:ring-brand-600/30 ${isOverdue(t) ? "outline-2 outline-red-500 -outline-offset-1" : stuckLevel({ ...t, stage: s }) ? "outline-2 outline-orange-500 -outline-offset-1" : t.waitingSince ? "opacity-75" : ""}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-neutral-500" dir="ltr">{txNumber(t.number)}</span>
                    {t.priority !== "NORMAL" && <Badge className={PRIORITY_STYLES[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge>}
                  </div>
                  <div className="text-sm font-medium">{t.title}</div>
                  {(t.confidential || isOverdue(t)) && <div className="mt-1 flex flex-wrap gap-1">{t.confidential && <ConfidentialBadge />}{isOverdue(t) && <OverdueBadge due={t.dueDate!} />}</div>}
                  <div className="mt-1 flex flex-wrap items-center gap-1"><TxFlowFlags t={t} /></div>
                  <div className="text-xs text-neutral-500 mt-1">{t.company.name}</div>
                  <div className="flex justify-between text-xs mt-2 text-neutral-500">
                    <span>{t.assignee?.name ?? "—"}{t.assignee && !t.acceptedAt && <span className="block text-amber-700">بانتظار الاستلام</span>}</span>
                    <span className={isOverdue(t) ? "text-red-600 font-semibold" : ""}>{formatDate(t.dueDate)}</span>
                  </div>
                </Link>
                </DragCard>
              ))}
            </div>
          </DropColumn>
        ))}
      </div>
      </BoardDnd>
    </div>
  );
}
