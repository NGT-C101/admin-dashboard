// عروض أسعار التجديد: من خطة التجديدات أو قبل انتهاء العقد
import "server-only";
import { getCompanyProfile } from "./company";
import { db } from "./db";
import { formatDate } from "./format";
import { lineTotal, quoteTotals } from "./quotes";
import { DAY_MS, riyadhToday } from "./time";

type Line = { description: string; quantity: number; unitPrice: number; serviceTypeId: string | null };

export async function createDraftQuote(d: { clientId: string; companyId: string | null; title: string; lines: Line[]; userId: string; notes?: string; renewalOfId?: string; paymentTerms?: string }) {
  const { quoteValidityDays } = await getCompanyProfile();
  const today = riyadhToday();
  const totals = quoteTotals(d.lines);
  return db.quote.create({
    data: {
      clientId: d.clientId, companyId: d.companyId, title: d.title.slice(0, 200), issueDate: today,
      validUntil: new Date(today.getTime() + quoteValidityDays * DAY_MS), ...totals, notes: d.notes ?? null, paymentTerms: d.paymentTerms ?? null,
      renewalOfId: d.renewalOfId ?? null, createdById: d.userId,
      items: { create: d.lines.map((l, order) => ({ ...l, description: l.description.slice(0, 300), order, lineTotal: lineTotal(l) })) },
    },
  });
}

// عرض تجديد عقد: الباقة الشهرية 12 شهراً بقيمة الشهر، وغيرها بقيمة العقد، مع نسبة زيادة اختيارية
export async function contractRenewalQuote(contractId: string, pct: number, userId: string) {
  const c = await db.contract.findUnique({ where: { id: contractId }, include: { client: { select: { name: true } } } });
  if (!c || c.cancelledAt) return null;
  const unit = Math.round(Number(c.value ?? 0) * (1 + pct / 100) * 100) / 100;
  const monthly = c.type === "MONTHLY";
  return createDraftQuote({
    clientId: c.clientId, companyId: c.companyId, userId, renewalOfId: c.id,
    title: `تجديد ${c.title}`,
    paymentTerms: monthly ? "اشتراك شهري" : undefined,
    lines: [{ description: monthly ? `${c.title} — اشتراك شهري (12 شهراً)${c.monthlyQuota ? `، يشمل ${c.monthlyQuota} معاملة شهرياً` : ""}` : `تجديد ${c.title} لمدة سنة`, quantity: monthly ? 12 : 1, unitPrice: unit, serviceTypeId: null }],
    notes: `عرض تجديد للعقد المنتهي في ${c.endDate ? formatDate(c.endDate) : "—"}${pct ? ` بزيادة ${pct}%` : ""}.`,
  });
}

// عند قبول عرض التجديد: تمديد العقد سنة وتحديث قيمته
export async function applyRenewalAccepted(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, include: { items: true, renewalOf: true } });
  const c = q?.renewalOf;
  if (!q || !c || c.cancelledAt) return;
  const from = c.endDate && c.endDate > new Date() ? c.endDate : riyadhToday();
  const end = new Date(from); end.setUTCFullYear(end.getUTCFullYear() + 1);
  const value = c.type === "MONTHLY" ? q.items[0]?.unitPrice ?? c.value : q.subtotal;
  await db.contract.update({ where: { id: c.id }, data: { endDate: end, value } });
}
