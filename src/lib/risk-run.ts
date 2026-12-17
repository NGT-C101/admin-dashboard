import "server-only";
// تذكيرات سجل المخاطر: مراجعة مستحقة (لمسؤول الخطر، وإلا للإدارة)، وإجراء معالجة تجاوز موعده (للمكلّف)
import { db } from "./db";
import { notify } from "./notifications";
import { execUsers } from "./risk-server";
import { riskNumber } from "./risks";
import { dateKey } from "./time";

export async function riskAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  const due = await db.risk.findMany({ where: { status: { not: "CLOSED" }, nextReviewAt: { lte: today } }, select: { id: true, number: true, title: true, ownerId: true, nextReviewAt: true } });
  const execs = due.some((r) => !r.ownerId) ? await execUsers() : [];
  for (const r of due) {
    if (!(await once(`risk-rev:${r.id}:${dateKey(r.nextReviewAt)}`))) continue;
    await notify({ to: r.ownerId ? [r.ownerId] : execs, kind: "MANAGEMENT", href: `/executive/risks/${r.id}`, title: `حان موعد مراجعة الخطر ${riskNumber(r.number)} «${r.title}»` });
    sent++;
  }
  const late = await db.riskAction.findMany({ where: { doneAt: null, dueAt: { lt: today }, assigneeId: { not: null }, risk: { status: { not: "CLOSED" } } }, select: { id: true, title: true, dueAt: true, assigneeId: true, risk: { select: { id: true, number: true, ownerId: true } } } });
  for (const a of late) {
    if (!(await once(`risk-act:${a.id}:${dateKey(a.dueAt!)}`))) continue;
    await notify({ to: [...new Set([a.assigneeId!, ...(a.risk.ownerId ? [a.risk.ownerId] : [])])], kind: "MANAGEMENT", href: `/executive/risks/${a.risk.id}`, title: `إجراء متأخر في الخطر ${riskNumber(a.risk.number)}: ${a.title}` });
    sent++;
  }
  return sent;
}
