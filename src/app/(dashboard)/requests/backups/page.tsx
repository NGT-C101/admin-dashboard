import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { sectionUsers } from "@/lib/notifications";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { saveBackups } from "../insights-actions";

export const metadata = { title: "بديل الإجازة" };

// بديل كل موظف في المعاملات: تُحوَّل إليه معاملاته الجارية تلقائياً عند بدء إجازته المعتمدة، وتعود بعد انتهائها
export default async function BackupsPage() {
  const user = await requireSection("requests");
  const manage = can(user, "requests", "MANAGE");
  const today = riyadhToday();
  const ids = await sectionUsers("requests", "EDIT");
  const [users, leaves, handovers, openCounts] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true, txBackupId: true } }),
    db.leaveRequest.findMany({
      where: { kind: "LEAVE", status: "APPROVED", endDate: { gte: today }, startDate: { lte: new Date(today.getTime() + 30 * DAY_MS) }, employee: { userId: { in: ids } } },
      orderBy: { startDate: "asc" }, select: { startDate: true, endDate: true, employee: { select: { userId: true } } },
    }),
    db.txHandover.findMany({
      where: { returnedAt: null }, orderBy: { createdAt: "desc" },
      select: { returnUntil: true, transaction: { select: { id: true, number: true, title: true } }, fromUser: { select: { name: true } }, toUser: { select: { name: true } } },
    }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "OPEN" } }, _count: true }),
  ]);
  const leaveOf = new Map<string, { startDate: Date; endDate: Date }>();
  for (const l of leaves) if (!leaveOf.has(l.employee.userId!)) leaveOf.set(l.employee.userId!, l);
  const count = new Map(openCounts.map((c) => [c.assigneeId!, c._count]));
  const names = new Map(users.map((u) => [u.id, u.name]));

  const table = (
          <table className="table">
      <thead><tr><th>الموظف</th><th>معاملاته الجارية</th><th>الإجازة</th><th>البديل</th></tr></thead>
      <tbody>
        {users.map((u) => {
          const lv = leaveOf.get(u.id);
          const now = lv && lv.startDate <= today;
          return (
            <tr key={u.id}>
              <td className="font-medium">{u.name}</td>
              <td className="tabular-nums">{count.get(u.id) ?? 0}</td>
              <td>{lv ? <Badge className={now ? "bg-sky-50 text-sky-800 ring-sky-200" : "bg-neutral-100 text-neutral-600 ring-neutral-200"}>{now ? "في إجازة" : "إجازة قادمة"} {formatDate(lv.startDate)} – {formatDate(lv.endDate)}</Badge> : "—"}</td>
              <td>
                {manage ? (
                  <select name={`b_${u.id}`} defaultValue={u.txBackupId ?? ""} className="input w-auto min-w-44" aria-label={`بديل ${u.name}`}>
                    <option value="">بدون بديل</option>
                    {users.filter((o) => o.id !== u.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                ) : (u.txBackupId ? names.get(u.txBackupId) ?? "—" : "—")}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="بديل الإجازة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "بديل الإجازة" }]} />
      <p className="text-sm text-navy-100">
        حدّد بديلاً لكل موظف: يوم بدء إجازته المعتمدة (من نظام الإجازات) تُحوَّل معاملاته الجارية إلى البديل تلقائياً مع إشعار، وتعود إليه صباح اليوم التالي لانتهاء الإجازة — فلا تتوقف معاملات العملاء. لا يتم التحويل إن كان البديل نفسه في إجازة.
      </p>
      <section className="card overflow-x-auto">
        {manage ? <ActionForm action={saveBackups} submitLabel="حفظ وتطبيق" resetOnSuccess={false} className="space-y-3 p-3">{table}</ActionForm> : table}
      </section>
      <section className="card p-4">
        <h2 className="font-semibold">المعاملات المحوّلة حالياً <span className="text-sm font-normal text-neutral-500">({handovers.length})</span></h2>
        {handovers.length === 0 ? <p className="mt-1 text-sm text-neutral-500">لا توجد معاملات محوّلة الآن.</p> : (
          <ul className="mt-2 divide-y divide-neutral-100 text-sm">
            {handovers.map((h) => (
              <li key={h.transaction.id} className="py-1.5">
                <Link href={`/requests/all/${h.transaction.id}`} className="hover:underline"><b dir="ltr" className="text-brand-700">{txNumber(h.transaction.number)}</b> {h.transaction.title}</Link>
                <span className="block text-xs text-neutral-500">من {h.fromUser.name} إلى {h.toUser.name} — تعود بعد {formatDate(h.returnUntil)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
