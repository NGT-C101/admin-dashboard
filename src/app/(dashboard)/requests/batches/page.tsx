// دفعات المعاملات المتطابقة: قائمة الدفعات وتقدّم كل دفعة
import Link from "next/link";
import { Layers, Plus } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { batchPercent, batchPath } from "@/lib/tx-batch";
import { overdueWhere } from "@/lib/tx-workflow";

export const metadata = { title: "دفعات المعاملات" };

export default async function BatchesPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireSection("requests");
  const { all } = await searchParams;
  const vis = visibleTxWhere(user);
  const batches = await db.txBatch.findMany({
    where: { transactions: { some: vis } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, title: true, createdAt: true,
      company: { select: { name: true, client: { select: { name: true } } } },
      serviceType: { select: { name: true } },
      createdBy: { select: { name: true } },
    },
  });
  // التقدّم من المعاملات التي يراها المستخدم فقط
  const ids = batches.map((b) => b.id);
  const [byKind, overdue] = await Promise.all([
    db.transaction.groupBy({ by: ["batchId", "stageId"], where: { AND: [vis, { batchId: { in: ids } }] }, _count: true }),
    db.transaction.groupBy({ by: ["batchId"], where: { AND: [vis, { batchId: { in: ids } }, overdueWhere()] }, _count: true }),
  ]);
  const stages = new Map((await db.stage.findMany({ select: { id: true, kind: true } })).map((s) => [s.id, s.kind]));
  const progress = new Map<string, { total: number; done: number; open: number; canceled: number; overdue: number }>();
  for (const r of byKind) {
    const p = progress.get(r.batchId!) ?? { total: 0, done: 0, open: 0, canceled: 0, overdue: 0 };
    const k = stages.get(r.stageId);
    p.total += r._count;
    if (k === "DONE") p.done += r._count; else if (k === "CANCELLED") p.canceled += r._count; else p.open += r._count;
    progress.set(r.batchId!, p);
  }
  for (const r of overdue) { const p = progress.get(r.batchId!); if (p) p.overdue = r._count; }
  const rows = batches.map((b) => ({ ...b, p: progress.get(b.id)! })).filter((b) => all || b.p.open > 0);
  const closed = batches.length - batches.filter((b) => progress.get(b.id)!.open > 0).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="دفعات المعاملات"
        subtitle="معاملات متطابقة لنفس الشركة (مثل تجديد إقامات عدة عمال) تُفتح وتُتابع وتُحرَّك معاً، وكل معاملة تحتفظ بحالتها."
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "الدفعات" }]}
        actions={can(user, "requests", "EDIT") && <Link href="/requests/batches/new" className="btn-primary"><Plus size={16} /> دفعة جديدة</Link>}
      />
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/requests/batches" prefetch={false} className={`rounded-full border px-3 py-1.5 ${!all ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>الجارية</Link>
        <Link href="/requests/batches?all=1" prefetch={false} className={`rounded-full border px-3 py-1.5 ${all ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>الكل{closed ? ` (منها ${closed} مكتملة)` : ""}</Link>
      </div>
      {rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-neutral-600">
          <Layers className="mx-auto mb-2 text-neutral-400" size={28} aria-hidden="true" />
          {all ? "لا توجد دفعات بعد." : "لا توجد دفعات جارية."} افتح دفعة عندما يكون لنفس الشركة عدة معاملات متشابهة.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>الدفعة</th><th>الشركة</th><th>الخدمة</th><th>التقدّم</th><th>متأخرة</th><th>أُنشئت</th></tr>
            </thead>
            <tbody>
              {rows.map((b) => {
                const pct = batchPercent(b.p);
                return (
                  <tr key={b.id}>
                    <td><Link href={batchPath(b.id)} className="link font-semibold">{b.title}</Link><div className="text-xs text-neutral-500">{b.p.total} معاملة</div></td>
                    <td>{b.company.name}<div className="text-xs text-neutral-500">{b.company.client.name}</div></td>
                    <td>{b.serviceType?.name ?? "—"}</td>
                    <td className="min-w-40">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`تقدّم الدفعة ${b.title}`}>
                          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs font-semibold tabular-nums">{pct}%</span>
                      </div>
                      <div className="mt-1 text-xs text-neutral-500">منجزة {b.p.done} · جارية {b.p.open}{b.p.canceled ? ` · ملغاة ${b.p.canceled}` : ""}</div>
                    </td>
                    <td>{b.p.overdue ? <span className="font-semibold text-red-700">{b.p.overdue}</span> : <span className="text-neutral-400">—</span>}</td>
                    <td className="whitespace-nowrap text-xs">{formatDate(b.createdAt)}<div className="text-neutral-500">{b.createdBy.name}</div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
