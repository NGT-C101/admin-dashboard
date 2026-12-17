// اتفاقية مستوى الخدمة لكل عميل: تصنيف (ذهبي/فضي/عادي) يحدد نسبة الموعد المستهدف من المدة
// المعيارية للخدمة، وسرعة التصعيد عند التعثر في مرحلة أو التأخر عن الموعد
import type { PrismaClient, ServiceTier } from "@prisma/client";
import { DAY_MS, riyadhToday } from "./time";

export const TIERS = ["GOLD", "SILVER", "STANDARD"] as const satisfies readonly ServiceTier[];
export const TIER_LABELS: Record<ServiceTier, string> = { GOLD: "ذهبي", SILVER: "فضي", STANDARD: "عادي" };
export const TIER_STYLES: Record<ServiceTier, string> = {
  GOLD: "bg-amber-50 text-amber-800 ring-amber-300",
  SILVER: "bg-slate-100 text-slate-700 ring-slate-300",
  STANDARD: "bg-white text-slate-500 ring-slate-200",
};

// duePct: نسبة الموعد المستهدف من المدة المعيارية للخدمة
// escalatePct: نسبة حدود التصعيد (أيام المرحلة القصوى وأيام التأخر عن الموعد) — الأقل يعني تصعيداً أسرع
// target: نسبة الالتزام المستهدفة بالمواعيد في التقرير الشهري
export type TierRule = { duePct: number; escalatePct: number; target: number };
export type SlaPolicy = Record<ServiceTier, TierRule>;
export const DEFAULT_SLA_POLICY: SlaPolicy = {
  GOLD: { duePct: 70, escalatePct: 50, target: 95 },
  SILVER: { duePct: 85, escalatePct: 75, target: 90 },
  STANDARD: { duePct: 100, escalatePct: 100, target: 85 },
};
export const PCT_LIMITS = { duePct: [30, 150], escalatePct: [25, 200], target: [50, 100] } as const;

const clamp = (v: unknown, [lo, hi]: readonly [number, number], dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

export function parseSlaPolicy(raw: string | null | undefined): SlaPolicy {
  let j: Record<string, Partial<TierRule>> = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const out = {} as SlaPolicy;
  for (const t of TIERS) {
    const d = DEFAULT_SLA_POLICY[t], r = j?.[t] ?? {};
    out[t] = {
      duePct: clamp(r.duePct, PCT_LIMITS.duePct, d.duePct),
      escalatePct: clamp(r.escalatePct, PCT_LIMITS.escalatePct, d.escalatePct),
      target: clamp(r.target, PCT_LIMITS.target, d.target),
    };
  }
  return out;
}

const KEY = "sla-tier-policy";
export async function getSlaPolicy(db: PrismaClient) {
  return parseSlaPolicy((await db.appMeta.findUnique({ where: { key: KEY } }))?.value);
}
export async function saveSlaPolicy(db: PrismaClient, p: SlaPolicy) {
  const value = JSON.stringify(p);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

// أيام الموعد المستهدف للعميل: نسبة من المدة المعيارية، يوم واحد على الأقل
export const tierDueDays = (slaDays: number, duePct: number) => Math.max(1, Math.round((slaDays * duePct) / 100));
// حد تصعيد معدَّل حسب التصنيف (لا يقل عن يوم)
export const scaleDays = (days: number, escalatePct: number) => Math.max(1, Math.ceil((days * escalatePct) / 100));
// حدود تصعيد التأخر عن الموعد بعد التعديل، تبقى متصاعدة
export function scaledSteps(steps: readonly number[], escalatePct: number) {
  const out: number[] = [];
  for (const s of steps) out.push(Math.max(scaleDays(s, escalatePct), (out.at(-1) ?? 0) + 1));
  return out;
}

// أُنجزت في موعدها: يوم الإنجاز (بتوقيت السعودية) لا يتجاوز يوم الموعد المستهدف
export const metDue = (dueDate: Date, doneAt: Date) => riyadhToday(doneAt).getTime() <= riyadhToday(dueDate).getTime();
export const lateDays = (dueDate: Date, doneAt: Date) =>
  Math.max(0, Math.round((riyadhToday(doneAt).getTime() - riyadhToday(dueDate).getTime()) / DAY_MS));

export async function companyTier(db: PrismaClient, companyId: string | null | undefined): Promise<ServiceTier> {
  if (!companyId) return "STANDARD";
  const c = await db.company.findUnique({ where: { id: companyId }, select: { client: { select: { tier: true } } } });
  return c?.client?.tier ?? "STANDARD";
}

// الشهر بصيغة YYYY-MM → حدوده (منتصف ليل الرياض) — يُرجع null للصيغة غير الصالحة
export function monthRange(m: string | undefined) {
  const ok = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  if (!ok) return null;
  const [y, mo] = m.split("-").map(Number);
  const OFFSET = 3 * 3600000;
  return { from: new Date(Date.UTC(y, mo - 1, 1) - OFFSET), to: new Date(Date.UTC(y, mo, 1) - OFFSET) };
}
