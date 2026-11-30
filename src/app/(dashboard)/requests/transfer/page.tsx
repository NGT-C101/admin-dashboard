import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import StageBadge from "@/components/ui/StageBadge";
import { isOverdue } from "@/components/TransactionsTable";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { transferTransactions } from "../tx-extra-actions";

export const metadata = { title: "نقل معاملات موظف" };

// نقل معاملات موظف جارية إلى زميل دفعة واحدة (إجازة، استقالة، إعادة توزيع)
export default async function TransferPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireSection("requests", "MANAGE");
  const { from } = await searchParams;
  const [holders, users] = await Promise.all([
    db.user.findMany({
      where: { assignedTransactions: { some: { stage: { kind: "OPEN" } } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, active: true, _count: { select: { assignedTransactions: { where: { stage: { kind: "OPEN" } } } } } },
    }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const fromUser = holders.find((h) => h.id === from);
  const txs = fromUser ? await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { assigneeId: fromUser.id, stage: { kind: "OPEN" } }] },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: { stage: true, company: { select: { name: true } } },
  }) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="نقل معاملات موظف" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "نقل المعاملات" }]} />

      <form className="card p-5 flex flex-wrap items-end gap-3">
        <Field label="الموظف الحالي">
          <select name="from" defaultValue={from ?? ""} className="input min-w-64">
            <option value="" disabled>اختر الموظف</option>
            {holders.map((h) => (
              <option key={h.id} value={h.id}>{h.name} — {h._count.assignedTransactions} جارية{h.active ? "" : " (حساب موقوف)"}</option>
            ))}
          </select>
        </Field>
        <button className="btn-secondary">عرض معاملاته</button>
      </form>

      {fromUser && (
        txs.length === 0 ? <p className="card p-6 text-center text-neutral-500">لا توجد معاملات جارية لهذا الموظف.</p> : (
          <ActionForm action={transferTransactions} submitLabel="نقل المعاملات المحددة" className="card p-5 space-y-4" confirm="سيتم نقل المعاملات المحددة، ويجب على الموظف الجديد استلامها بتعهد. هل تريد المتابعة؟">
            <input type="hidden" name="fromId" value={fromUser.id} />
            <p className="text-sm text-neutral-600">معاملات <b>{fromUser.name}</b> الجارية. ألغِ تحديد ما لا تريد نقله.</p>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th className="w-10"><span className="sr-only">تحديد</span></th><th>الرقم</th><th>المعاملة</th><th>الشركة</th><th>المرحلة</th><th>الموعد</th></tr></thead>
                <tbody>
                  {txs.map((t) => (
                    <tr key={t.id}>
                      <td><input type="checkbox" name="txIds" value={t.id} defaultChecked className="size-4 accent-brand-600" aria-label={`تحديد ${txNumber(t.number)}`} /></td>
                      <td dir="ltr" className="text-right"><Link href={`/requests/all/${t.id}`} className="link">{txNumber(t.number)}</Link></td>
                      <td>{t.title}</td>
                      <td>{t.company.name}</td>
                      <td><StageBadge name={t.stage.name} kind={t.stage.kind} color={t.stage.color} /></td>
                      <td className={isOverdue(t) ? "text-rose-600 font-semibold" : ""}>{formatDate(t.dueDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نقلها إلى *">
                <select name="toId" required defaultValue="" className="input">
                  <option value="" disabled>اختر الموظف</option>
                  {users.filter((u) => u.id !== fromUser.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label="سبب النقل">
                <input name="note" placeholder="مثال: إجازة سنوية للموظف" className="input" />
              </Field>
            </div>
            <p className="text-xs text-neutral-500">تُسجَّل عملية النقل في سجل كل معاملة، ويصل للموظفين إشعار، ويستلم الموظف الجديد المعاملات بتعهد قبل متابعتها.</p>
          </ActionForm>
        )
      )}
    </div>
  );
}
