import "server-only";
// تذكيرات تراخيص الشركة واشتراكاتها: ضمن مهلة التذكير ثم قبل 7 أيام ثم عند الانتهاء — مرة لكل تاريخ انتهاء ومرحلة
import { db } from "./db";
import { formatDate } from "./format";
import { notify, sectionUsers } from "./notifications";
import { reminderStage } from "./org-items";
import { dateKey } from "./time";

export async function orgItemAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const items = await db.orgItem.findMany({ where: { status: "ACTIVE", expiryDate: { not: null } }, select: { id: true, title: true, expiryDate: true, remindDays: true, autoRenew: true, ownerId: true } });
  if (!items.length) return 0;
  const staff = await sectionUsers("admin-affairs", "EDIT");
  let sent = 0;
  for (const i of items) {
    const stage = reminderStage(i.expiryDate!, i.remindDays, today);
    if (!stage) continue;
    // التجديد التلقائي: تنبيه واحد قبل 7 أيام للتأكد من وسيلة الدفع، ثم عند الانتهاء إن لم يُحدَّث التاريخ
    if (i.autoRenew && stage === "early") continue;
    if (!(await once(`orgitem:${i.id}:${dateKey(i.expiryDate!)}:${stage}`))) continue;
    const to = [...new Set([...staff, ...(i.ownerId ? [i.ownerId] : [])])];
    const title = stage === "expired"
      ? `انتهى «${i.title}» — سجّل التجديد أو ألغِ البند`
      : i.autoRenew ? `«${i.title}» يتجدد تلقائياً في ${formatDate(i.expiryDate!)}` : `«${i.title}» ينتهي في ${formatDate(i.expiryDate!)}`;
    await notify({ to, kind: "CUSTODY", href: `/admin-affairs/licenses/${i.id}`, title, body: i.autoRenew && stage !== "expired" ? "تأكد من صلاحية وسيلة الدفع" : undefined });
    sent++;
  }
  return sent;
}
