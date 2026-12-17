import "server-only";
// سجل المخاطر — من يرى ماذا، ومستلمو تنبيهات الإدارة، والمخاطر المقترحة من بيانات المنصة
import type { RiskCategory } from "@prisma/client";
import type { CurrentUser } from "./auth";
import { db } from "./db";
import { canSeeExecutive, executiveViewers } from "./executive";
import { DOCS } from "./fleet";
import { orgDaysTo } from "./org-items";
import { DAY_MS, dateKey } from "./time";

export { canSeeExecutive as canSeeRisks };

/** يفتح الخطر: الإدارة التنفيذية، ومسؤوله، ومن أُسند إليه إجراء فيه */
export async function canOpenRisk(user: CurrentUser, risk: { ownerId: string | null; actions: { assigneeId: string | null }[] }) {
  return risk.ownerId === user.id || risk.actions.some((a) => a.assigneeId === user.id) || (await canSeeExecutive(user));
}

/** مدراء النظام ومن اختارهم المدير للوحة التنفيذية */
export async function execUsers() {
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  return [...new Set([...admins.map((a) => a.id), ...(await executiveViewers())])];
}

export type Signal = { key: string; title: string; cause: string; category: RiskCategory; likelihood: number; impact: number };

/** مخاطر مقترحة من بيانات المنصة — بلا أسماء عملاء ولا مبالغ */
export async function riskSignals(today: Date): Promise<Signal[]> {
  const out: Signal[] = [];
  // 1) تراخيص الشركة المنتهية أو التي تنتهي خلال 30 يوماً
  const items = await db.orgItem.findMany({ where: { status: "ACTIVE", expiryDate: { lte: new Date(today.getTime() + 30 * DAY_MS) } }, select: { id: true, title: true, type: true, expiryDate: true } });
  for (const i of items) {
    const left = orgDaysTo(i.expiryDate!, today);
    out.push({
      key: `orgitem:${i.id}:${dateKey(i.expiryDate!)}`, category: "COMPLIANCE",
      title: left < 0 ? `انتهاء «${i.title}» دون تجديد` : `قرب انتهاء «${i.title}»`,
      cause: left < 0 ? `انتهى منذ ${-left} يوماً` : `ينتهي خلال ${left} يوماً`,
      likelihood: left < 0 ? 5 : 4, impact: i.type === "LICENSE" ? 4 : i.type === "CERTIFICATE" ? 3 : 2,
    });
  }
  // 2) تركّز الإيرادات: نصيب أكبر عميل من فواتير آخر 12 شهراً
  const since = new Date(today.getTime() - 365 * DAY_MS);
  const rev = await db.invoice.groupBy({ by: ["clientId"], where: { status: "ISSUED", kind: "INVOICE", issueDate: { gte: since } }, _sum: { subtotal: true } });
  const total = rev.reduce((s, r) => s + Number(r._sum.subtotal ?? 0), 0);
  if (total > 0 && rev.length >= 3) {
    const top = Math.max(...rev.map((r) => Number(r._sum.subtotal ?? 0)));
    const share = Math.round((top / total) * 100);
    if (share >= 25)
      out.push({ key: `concentration:${today.getUTCFullYear()}`, category: "STRATEGIC", title: `الاعتماد على عميل واحد في ${share}% من الإيرادات`, cause: "نصيب أكبر عميل من فواتير آخر 12 شهراً", likelihood: 3, impact: share >= 40 ? 5 : 4 });
  }
  // 3) وثائق سيارات الشركة المنتهية
  const cars = await db.vehicle.findMany({ where: { asset: { status: { notIn: ["RETIRED", "LOST"] } } }, select: { id: true, plate: true, registrationExpiry: true, insuranceExpiry: true, inspectionExpiry: true } });
  for (const v of cars) for (const d of DOCS) {
    const exp = v[d.key];
    if (exp && exp < today) out.push({ key: `fleet:${v.id}:${d.key}:${dateKey(exp)}`, category: "OPERATIONAL", title: `انتهاء ${d.label} للسيارة ${v.plate}`, cause: "استخدام السيارة يعرّض الشركة للمخالفة", likelihood: 4, impact: d.key === "insuranceExpiry" ? 4 : 3 });
  }
  if (!out.length) return out;
  const used = new Set((await db.risk.findMany({ where: { signalKey: { in: out.map((s) => s.key) } }, select: { signalKey: true } })).map((r) => r.signalKey));
  return out.filter((s) => !used.has(s.key));
}
