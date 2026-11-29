// تحميل مؤشرات العملاء دفعة واحدة (للقائمة وصفحة العميل)
import "server-only";
import { contractState } from "./clients";
import { type Health, clientHealth } from "./crm";
import { db } from "./db";
import { DAY_MS } from "./time";

export type ClientStats = { openTx: number; overdueTx: number; lastContact: Date | null; lastActivity: Date | null; fees: number; health: Health | null; companies: number };

export async function clientStats(clients: { id: string; status: string; createdAt: Date }[]): Promise<Map<string, ClientStats>> {
  const ids = clients.map((c) => c.id);
  const now = new Date(), soon = new Date(Date.now() + 30 * DAY_MS);
  const [companies, contacts, txs, docs, contracts] = await Promise.all([
    db.company.findMany({ where: { clientId: { in: ids } }, select: { id: true, clientId: true, crExpiry: true } }),
    db.interaction.groupBy({ by: ["clientId"], where: { clientId: { in: ids } }, _max: { occurredAt: true } }),
    db.transaction.findMany({
      where: { company: { clientId: { in: ids } } },
      select: { company: { select: { clientId: true } }, updatedAt: true, dueDate: true, fee: true, stage: { select: { kind: true } } },
    }),
    db.document.findMany({
      where: { expiresAt: { not: null, lt: soon }, OR: [{ clientId: { in: ids } }, { company: { clientId: { in: ids } } }] },
      select: { clientId: true, company: { select: { clientId: true } }, expiresAt: true },
    }),
    db.contract.findMany({ where: { clientId: { in: ids } }, select: { clientId: true, startDate: true, endDate: true, cancelledAt: true } }),
  ]);
  const out = new Map<string, ClientStats>();
  for (const c of clients) {
    const comps = companies.filter((x) => x.clientId === c.id);
    const t = txs.filter((x) => x.company.clientId === c.id);
    const open = t.filter((x) => x.stage.kind === "OPEN");
    const overdue = open.filter((x) => x.dueDate && x.dueDate < now).length;
    const d = docs.filter((x) => (x.clientId ?? x.company?.clientId) === c.id);
    const expired = d.filter((x) => x.expiresAt! < now).length + comps.filter((x) => x.crExpiry && x.crExpiry < now).length;
    const expiring = d.length - d.filter((x) => x.expiresAt! < now).length + comps.filter((x) => x.crExpiry && x.crExpiry >= now && x.crExpiry < soon).length;
    const ks = contracts.filter((x) => x.clientId === c.id).map(contractState);
    const lastContact = contacts.find((x) => x.clientId === c.id)?._max.occurredAt ?? null;
    const lastActivity = t.reduce<Date | null>((m, x) => (!m || x.updatedAt > m ? x.updatedAt : m), null);
    out.set(c.id, {
      openTx: open.length, overdueTx: overdue, lastContact, lastActivity, companies: comps.length,
      fees: t.filter((x) => x.stage.kind !== "CANCELLED").reduce((s, x) => s + Number(x.fee ?? 0), 0),
      health: clientHealth({
        status: c.status, lastContact, lastActivity, overdueTx: overdue, openTx: open.length, expiredDocs: expired, expiringDocs: expiring,
        activeContracts: ks.filter((k) => k === "active" || k === "ending").length, endedContracts: ks.filter((k) => k === "expired").length, createdAt: c.createdAt,
      }),
    });
  }
  return out;
}
