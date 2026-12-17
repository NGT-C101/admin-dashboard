import "server-only";
// تنبيه يومي للحسابات: فواتير موردين تستحق خلال 3 أيام، وأخرى تجاوزت استحقاقها (كل فاتورة مرة لكل مرحلة)
import { billBalance } from "./bills";
import { db } from "./db";
import { notify, sectionUsers } from "./notifications";
import { DAY_MS, dateKey } from "./time";

export async function billAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const bills = await db.supplierBill.findMany({ where: { status: "OPEN", dueDate: { lte: new Date(today.getTime() + 3 * DAY_MS) } }, select: { id: true, amount: true, paid: true, dueDate: true } });
  let soon = 0, late = 0;
  for (const b of bills) {
    if (billBalance(b) <= 0) continue;
    const stage = b.dueDate < today ? "late" : "soon";
    if (!(await once(`bill-${stage}:${b.id}:${dateKey(b.dueDate)}`))) continue;
    if (stage === "late") late++; else soon++;
  }
  if (!soon && !late) return 0;
  const parts = [soon ? `${soon} تستحق خلال 3 أيام` : "", late ? `${late} تجاوزت موعد استحقاقها` : ""].filter(Boolean).join("، و");
  await notify({ to: await sectionUsers("accounts", "MANAGE"), kind: "ACCOUNTS", href: late ? "/accounts/bills?tab=overdue" : "/accounts/bills", title: `فواتير موردين: ${parts}`, body: "راجع جدول السداد في «فواتير الموردين»" });
  return soon + late;
}
