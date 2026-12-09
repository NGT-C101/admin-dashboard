// البديل أثناء الإجازة: تُحوَّل المعاملات الجارية للبديل يوم بدء الإجازة المعتمدة، وتعود تلقائياً بعد انتهائها
import type { PrismaClient } from "@prisma/client";
import { formatDate, txNumber } from "./format";
import { notify } from "./notifications";

export async function runHandovers(db: PrismaClient, today: Date) {
  let moved = 0, returned = 0;
  const backTo = new Map<string, string[]>(), tookBack = new Map<string, { from: string; list: string[] }>();

  // 1) إعادة المعاملات بعد انتهاء الإجازة (أو إلغائها)
  const active = await db.txHandover.findMany({
    where: { returnedAt: null },
    include: {
      transaction: { select: { id: true, number: true, title: true, assigneeId: true, stage: { select: { kind: true } } } },
      fromUser: { select: { id: true, name: true, active: true } }, toUser: { select: { id: true, name: true } },
    },
  });
  const leaves = new Map((await db.leaveRequest.findMany({
    where: { id: { in: [...new Set(active.map((h) => h.leaveId))] } }, select: { id: true, status: true, endDate: true },
  })).map((l) => [l.id, l]));
  for (const h of active) {
    const lv = leaves.get(h.leaveId);
    const ended = !lv || lv.status !== "APPROVED" || lv.endDate < today;
    if (!ended) continue;
    const t = h.transaction;
    const back = t.stage.kind === "OPEN" && t.assigneeId === h.toUserId && h.fromUser.active;
    await db.$transaction([
      db.txHandover.update({ where: { id: h.id }, data: { returnedAt: new Date() } }),
      ...(back ? [
        db.transaction.update({ where: { id: t.id }, data: { assigneeId: h.fromUserId } }),
        db.transactionEvent.create({
          data: { transactionId: t.id, type: "ASSIGN", userId: h.fromUserId, targetUserId: h.fromUserId, note: `أُعيدت تلقائياً إلى ${h.fromUser.name} بعد انتهاء إجازته` },
        }),
        db.txChange.create({ data: { transactionId: t.id, field: "assigneeId", oldValue: h.toUser.name, newValue: `${h.fromUser.name} (عودة من الإجازة)` } }),
      ] : []),
    ]);
    if (back) {
      returned++;
      backTo.set(h.fromUserId, [...(backTo.get(h.fromUserId) ?? []), `${txNumber(t.number)} — ${t.title}`]);
    }
  }

  // 2) التحويل للبديل عند بدء الإجازة
  const onLeave = await db.leaveRequest.findMany({
    where: { kind: "LEAVE", status: "APPROVED", startDate: { lte: today }, endDate: { gte: today }, employee: { userId: { not: null } } },
    select: {
      id: true, endDate: true,
      employee: { select: { user: { select: { id: true, name: true, txBackup: { select: { id: true, name: true, active: true } } } } } },
    },
  });
  const away = new Set(onLeave.map((l) => l.employee.user!.id));
  for (const lv of onLeave) {
    const u = lv.employee.user!, b = u.txBackup;
    if (!b || !b.active || b.id === u.id || away.has(b.id)) continue; // البديل نفسه في إجازة: تبقى المعاملات
    const list = await db.transaction.findMany({
      where: { assigneeId: u.id, stage: { kind: "OPEN" }, handovers: { none: { returnedAt: null } } },
      select: { id: true, number: true, title: true },
    });
    for (const t of list) {
      await db.$transaction([
        db.transaction.update({ where: { id: t.id }, data: { assigneeId: b.id } }),
        db.txHandover.create({ data: { transactionId: t.id, fromUserId: u.id, toUserId: b.id, leaveId: lv.id, returnUntil: lv.endDate } }),
        db.transactionEvent.create({
          data: {
            transactionId: t.id, type: "ASSIGN", userId: u.id, targetUserId: b.id,
            note: `حُوّلت تلقائياً إلى ${b.name} أثناء إجازة ${u.name} (حتى ${formatDate(lv.endDate)})، وتعود إليه بعد انتهائها`,
          },
        }),
        db.txChange.create({ data: { transactionId: t.id, field: "assigneeId", oldValue: u.name, newValue: `${b.name} (بديل الإجازة)` } }),
      ]);
      moved++;
      const box = tookBack.get(b.id) ?? { from: u.name, list: [] };
      box.list.push(`${txNumber(t.number)} — ${t.title}`);
      tookBack.set(b.id, box);
    }
  }

  const count = (n: number) => (n === 1 ? "معاملة واحدة" : n === 2 ? "معاملتان" : n <= 10 ? `${n} معاملات` : `${n} معاملة`);
  const body = (l: string[]) => l.slice(0, 5).map((x) => `• ${x}`).join("\n") + (l.length > 5 ? `\n… و${l.length - 5} غيرها` : "");
  for (const [to, box] of tookBack) {
    await notify({ to: [to], kind: "TRANSACTION", href: "/requests/all?assignee=me", title: `حُوّلت إليك ${count(box.list.length)} مؤقتاً أثناء إجازة ${box.from}`, body: body(box.list) });
  }
  for (const [to, list] of backTo) {
    await notify({ to: [to], kind: "TRANSACTION", href: "/requests/all?assignee=me", title: `أهلاً بعودتك — أُعيدت إليك ${count(list.length)} من بديلك`, body: body(list) });
  }
  return moved + returned;
}
