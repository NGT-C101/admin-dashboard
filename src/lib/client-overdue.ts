import "server-only";
// متأخرات العميل عند بدء عمل جديد له: شريط تنبيه في المعاملة وعرض السعر، وإشعار للحسابات
import { collectionBoard } from "@/lib/collections";
import { baseDb, db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

/** بعد كم يوم تأخير يُبلَّغ المدير المالي عند فتح عمل جديد للعميل */
export const OVERDUE_ALERT_DAYS = 30;

export type ClientOverdue = { overdue: number; oldestDays: number; invoices: number; promiseOn: Date | null; disputed: boolean };

export async function clientOverdue(clientId: string): Promise<ClientOverdue | null> {
  const today = riyadhToday();
  const [row] = await collectionBoard(today, clientId);
  if (!row || row.overdue <= 0) return null;
  const promiseOn = row.promise && (row.promise.state === "UPCOMING" || row.promise.state === "TODAY") ? row.promise.on : null;
  return { overdue: row.overdue, oldestDays: row.oldestDays, invoices: row.invoices.filter((i) => (i.plan ? i.plan.overdue > 0 : !!i.dueDate && i.dueDate < today)).length, promiseOn, disputed: row.disputed };
}

async function once(key: string) {
  try { await baseDb.reminderLog.create({ data: { key } }); return true; } catch { return false; }
}

/** فتح معاملة أو عرض سعر لعميل متأخر السداد: تنبيه الحسابات وصاحب الملف (مرة لكل عميل في اليوم) */
export async function overdueNewWorkAlert(clientId: string, what: string, href: string, actorId: string) {
  const o = await clientOverdue(clientId);
  if (!o || o.oldestDays < OVERDUE_ALERT_DAYS) return;
  if (!(await once(`overdue-newwork:${clientId}:${riyadhToday().toISOString().slice(0, 10)}`))) return;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true, accountManagerId: true } });
  if (!client) return;
  const { notify, sectionUsers } = await import("./notifications");
  await notify({
    to: [...(await sectionUsers("accounts", "MANAGE")), client.accountManagerId], actorId, kind: "ACCOUNTS", href,
    title: `${what} لعميل متأخر السداد: ${client.name}`,
    body: `متأخرات ${formatSAR(o.overdue)} منذ ${o.oldestDays} يوماً — راجع التحصيل قبل المضي في العمل.`,
  });
}
