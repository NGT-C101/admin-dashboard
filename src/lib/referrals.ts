// برنامج الإحالة: سياسة المكافأة، واحتسابها، ورصد استحقاقها عند بلوغ مدفوعات العميل المُحال الحد الأدنى
import type { PrismaClient, ReferralLeadStatus, ReferralRewardStatus } from "@prisma/client";

export type ReferralPolicy = {
  enabled: boolean;
  kind: "FIXED" | "PERCENT"; // مبلغ ثابت أو نسبة من مدفوعات العميل المُحال وقت الاستحقاق
  value: number; // ريال أو نسبة مئوية
  maxReward: number; // سقف المكافأة للنسبة (0 = بلا سقف)
  minPaid: number; // أدنى مدفوعات للعميل المُحال حتى تُستحق المكافأة
  portalText: string; // نص يظهر للعميل في البوابة
};
export const DEFAULT_REFERRAL_POLICY: ReferralPolicy = {
  enabled: true, kind: "FIXED", value: 500, maxReward: 0, minPaid: 1000,
  portalText: "رشّحوا لنا من تعرفون من أصحاب المنشآت، ولكم مكافأة عند تعاقدهم معنا وسداد أول مستحقاتهم.",
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : d;
};
export function parseReferralPolicy(raw: string | null | undefined): ReferralPolicy {
  let j: Partial<ReferralPolicy> = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const d = DEFAULT_REFERRAL_POLICY;
  const kind = j.kind === "PERCENT" ? "PERCENT" : j.kind === "FIXED" ? "FIXED" : d.kind;
  return {
    enabled: typeof j.enabled === "boolean" ? j.enabled : d.enabled,
    kind,
    value: num(j.value, 0, kind === "PERCENT" ? 50 : 100000, d.value),
    maxReward: num(j.maxReward, 0, 100000, d.maxReward),
    minPaid: num(j.minPaid, 0, 10_000_000, d.minPaid),
    portalText: typeof j.portalText === "string" && j.portalText.trim() ? j.portalText.trim().slice(0, 400) : d.portalText,
  };
}

const KEY = "referral-policy";
export async function getReferralPolicy(db: PrismaClient) {
  return parseReferralPolicy((await db.appMeta.findUnique({ where: { key: KEY } }))?.value);
}
export async function saveReferralPolicy(db: PrismaClient, p: ReferralPolicy) {
  const value = JSON.stringify(p);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

// المكافأة المستحقة لعميل مُحال بلغت مدفوعاته paid (null = لم تُستحق بعد)
export function rewardFor(p: ReferralPolicy, paid: number): { amount: number; basis: string } | null {
  if (!p.enabled || paid < p.minPaid || p.value <= 0) return null;
  if (p.kind === "FIXED") return { amount: p.value, basis: `مبلغ ثابت ${p.value} ر.س` };
  let amount = Math.round(paid * p.value) / 100;
  if (p.maxReward > 0) amount = Math.min(amount, p.maxReward);
  return amount > 0 ? { amount, basis: `${p.value}% من مدفوعات ${paid.toFixed(2)} ر.س${p.maxReward > 0 ? ` (بسقف ${p.maxReward})` : ""}` } : null;
}

export const LEAD_STATUS_LABELS: Record<ReferralLeadStatus, string> = { NEW: "جديد", CONTACTED: "تم التواصل", CONVERTED: "أصبح عميلاً محتملاً", DECLINED: "لم يتم" };
export const LEAD_STATUS_STYLES: Record<ReferralLeadStatus, string> = {
  NEW: "bg-sky-50 text-sky-800 ring-sky-200", CONTACTED: "bg-amber-50 text-amber-800 ring-amber-200",
  CONVERTED: "bg-emerald-50 text-emerald-700 ring-emerald-200", DECLINED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const REWARD_STATUS_LABELS: Record<ReferralRewardStatus, string> = { PENDING: "بانتظار الاعتماد", APPROVED: "معتمدة بانتظار الصرف", PAID: "صُرفت", CANCELLED: "ملغاة" };
export const REWARD_STATUS_STYLES: Record<ReferralRewardStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200", APPROVED: "bg-sky-50 text-sky-800 ring-sky-200",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200", CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

// رصد المكافآت المستحقة: عملاء مُحالون بلا مكافأة بلغت مدفوعاتهم الحد الأدنى
export async function findDueRewards(db: PrismaClient, p: ReferralPolicy) {
  if (!p.enabled) return [];
  const referred = await db.client.findMany({
    where: { referredById: { not: null }, referralRewardOf: null, archivedAt: null },
    select: { id: true, name: true, referredById: true, referredBy: { select: { name: true, archivedAt: true, accountManagerId: true } } },
  });
  if (!referred.length) return [];
  const sums = await db.invoice.groupBy({
    by: ["clientId"], where: { clientId: { in: referred.map((c) => c.id) }, kind: "INVOICE", status: { not: "DRAFT" } }, _sum: { paid: true },
  });
  const paidOf = new Map(sums.map((s) => [s.clientId, Number(s._sum.paid ?? 0)]));
  return referred.flatMap((c) => {
    if (!c.referredBy || c.referredBy.archivedAt || c.referredById === c.id) return [];
    const paid = paidOf.get(c.id) ?? 0;
    const r = rewardFor(p, paid);
    return r ? [{ referredId: c.id, referredName: c.name, referrerId: c.referredById!, referrerName: c.referredBy.name, managerId: c.referredBy.accountManagerId, paid, ...r }] : [];
  });
}
