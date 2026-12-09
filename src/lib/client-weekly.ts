// التقرير الأسبوعي لمدير قسم العملاء: ما جرى خلال 7 أيام وأداء مديري الحسابات
import "server-only";
import { clientStats } from "./crm-data";
import { db } from "./db";
import { DAY_MS, riyadhToday } from "./time";

const OFFSET = 3 * 3600000;

// الأسبوع المنتهي في اليوم السابق لـ end (تواريخ @db.Date بتوقيت الرياض)
export function weekRange(endKey?: string) {
  const end = endKey && /^\d{4}-\d{2}-\d{2}$/.test(endKey) ? new Date(`${endKey}T00:00:00Z`) : riyadhToday();
  const start = new Date(end.getTime() - 7 * DAY_MS);
  // حدود فعلية للطوابع الزمنية
  return { start, end, from: new Date(start.getTime() - OFFSET), to: new Date(end.getTime() - OFFSET) };
}

export async function weeklyReport(endKey?: string) {
  const w = weekRange(endKey);
  const inWeek = { gte: w.from, lt: w.to };
  const today = riyadhToday();
  const soon = new Date(today.getTime() + 14 * DAY_MS);
  const [
    newClients, newLeads, dealsNew, dealsWon, dealsLost, txNew, txDone, interactions, compOpened, compResolved, compOpen, compLate,
    followLate, crSoon, contractsSoon, managers, liveClients,
  ] = await Promise.all([
    db.client.count({ where: { createdAt: inWeek, status: { not: "LEAD" } } }),
    db.client.count({ where: { createdAt: inWeek, status: "LEAD" } }),
    db.deal.count({ where: { createdAt: inWeek } }),
    db.deal.findMany({ where: { stage: "WON", closedAt: inWeek }, select: { value: true, ownerId: true } }),
    db.deal.count({ where: { stage: "LOST", closedAt: inWeek } }),
    db.transaction.findMany({ where: { createdAt: inWeek }, select: { fee: true, company: { select: { client: { select: { accountManagerId: true } } } } } }),
    db.transactionEvent.findMany({ where: { createdAt: inWeek, stage: { kind: "DONE" } }, distinct: ["transactionId"], select: { transactionId: true } }),
    db.interaction.findMany({ where: { occurredAt: inWeek }, select: { createdById: true, type: true } }),
    db.clientComplaint.count({ where: { createdAt: inWeek } }),
    db.clientComplaint.count({ where: { resolvedAt: inWeek } }),
    db.clientComplaint.count({ where: { status: { not: "RESOLVED" } } }),
    db.clientComplaint.count({ where: { status: { not: "RESOLVED" }, dueAt: { lt: today } } }),
    db.interaction.findMany({ where: { followUpDone: false, followUpAt: { lt: w.to }, client: { archivedAt: null } }, select: { assigneeId: true, createdById: true } }),
    db.company.count({ where: { client: { archivedAt: null }, crExpiry: { gte: today, lt: soon } } }),
    db.contract.count({ where: { cancelledAt: null, autoRenew: false, endDate: { gte: today, lt: soon } } }),
    db.user.findMany({ where: { active: true, managedClients: { some: { archivedAt: null } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.client.findMany({ where: { archivedAt: null, status: { not: "LEAD" } }, select: { id: true, status: true, createdAt: true, accountManagerId: true } }),
  ]);
  const stats = await clientStats(liveClients);
  const atRisk = liveClients.filter((c) => stats.get(c.id)?.health?.level === "risk");
  const watch = liveClients.filter((c) => stats.get(c.id)?.health?.level === "watch");
  const perManager = [...managers, { id: "", name: "بلا مدير حساب" }].map((m) => {
    const mine = liveClients.filter((c) => (c.accountManagerId ?? "") === m.id);
    return {
      id: m.id, name: m.name, clients: mine.length,
      contacts: m.id ? interactions.filter((i) => i.createdById === m.id).length : 0,
      followLate: m.id ? followLate.filter((f) => (f.assigneeId ?? f.createdById) === m.id).length : 0,
      txNew: txNew.filter((t) => (t.company.client.accountManagerId ?? "") === m.id).length,
      won: m.id ? dealsWon.filter((d) => d.ownerId === m.id).length : 0,
      risk: mine.filter((c) => stats.get(c.id)?.health?.level === "risk").length,
    };
  }).filter((r) => r.clients || r.contacts || r.txNew || r.won);
  return {
    ...w,
    newClients, newLeads, dealsNew, dealsWon: dealsWon.length, wonValue: dealsWon.reduce((s, d) => s + Number(d.value ?? 0), 0), dealsLost,
    txNew: txNew.length, txFees: txNew.reduce((s, t) => s + Number(t.fee ?? 0), 0), txDone: txDone.length,
    contacts: interactions.length, compOpened, compResolved, compOpen, compLate, followLate: followLate.length, crSoon, contractsSoon,
    atRisk: atRisk.length, watch: watch.length, perManager,
  };
}
