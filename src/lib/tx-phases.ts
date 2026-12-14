// السجل الزمني المرئي للمعاملة: كم قضت في كل مرحلة، وأين تجاوزت حدّ المرحلة أو رجعت لمرحلة سابقة
import "server-only";
import { db } from "@/lib/db";

export type TxPhase = { name: string; days: number; maxDays: number | null; current: boolean; back: boolean; from: Date };

const DAY = 86400000;
const r1 = (n: number) => Math.round(n * 10) / 10;

export async function txPhases(txId: string) {
  const tx = await db.transaction.findUnique({
    where: { id: txId },
    select: {
      createdAt: true, pausedDays: true, waitingSince: true,
      stage: { select: { kind: true } }, serviceType: { select: { slaDays: true } },
      events: { where: { stageId: { not: null } }, orderBy: { createdAt: "asc" }, select: { createdAt: true, stage: { select: { name: true, order: true, maxDays: true } } } },
      _count: { select: { govNotes: true, extensionRequests: true } },
    },
  });
  if (!tx) return null;
  const now = new Date();
  const days = (a: Date, b: Date) => r1((b.getTime() - a.getTime()) / DAY);
  const open = tx.stage.kind === "OPEN";
  const phases: TxPhase[] = [];
  if (tx.events.length && days(tx.createdAt, tx.events[0].createdAt) >= 1)
    phases.push({ name: "قبل أول نقل مرحلة", days: days(tx.createdAt, tx.events[0].createdAt), maxDays: null, current: false, back: false, from: tx.createdAt });
  tx.events.forEach((e, i) => {
    const next = tx.events[i + 1];
    const last = !next;
    if (last && !open) return; // المرحلة النهائية (منجزة/ملغاة) لا مدة لها
    const prev = tx.events[i - 1];
    phases.push({
      name: e.stage!.name, days: days(e.createdAt, next?.createdAt ?? now), maxDays: e.stage!.maxDays,
      current: last && open, back: !!prev && e.stage!.order < prev.stage!.order, from: e.createdAt,
    });
  });
  const end = open ? now : tx.events.at(-1)?.createdAt ?? now;
  return {
    phases,
    total: days(tx.createdAt, end),
    sla: tx.serviceType?.slaDays ?? null,
    waited: Math.min(Math.floor(days(tx.createdAt, end)), tx.pausedDays + (tx.waitingSince ? Math.floor(days(tx.waitingSince, now)) : 0)),
    govNotes: tx._count.govNotes,
    extensions: tx._count.extensionRequests,
    open,
  };
}
