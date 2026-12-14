// البصمة المالية للمعاملة: الأتعاب مقابل التكاليف (الإسناد الخارجي، وقت الفريق بسعر ساعة موحّد للمكتب،
// والرسوم التي دفعها المكتب ولم تُسترد) → صافي الربح والهامش
import "server-only";
import { db } from "@/lib/db";

const KEY = "tx-hourly-rate";
// سعر الساعة الموحّد للمكتب (ريال) — من الإعدادات، وليس من رواتب الموظفين
export async function getHourlyRate(): Promise<number> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  const n = Number(row?.value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
export async function setHourlyRate(n: number) {
  const value = String(Math.round(n * 100) / 100);
  await db.appMeta.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
}

export type Fingerprint = { fee: number; external: number; staff: number; unreimbursed: number; hours: number; costs: number; profit: number; margin: number | null };
type Money = { toString(): string } | number | null;
const n = (v: Money) => Number(v ?? 0);

export function fingerprint(t: {
  fee: Money; externals: { cost: Money; status: string }[];
  payments: { amount: Money; payer: string; reimbursedAt: Date | null }[]; minutes: number;
}, rate: number): Fingerprint {
  const fee = n(t.fee);
  const external = t.externals.filter((e) => e.status !== "CANCELLED").reduce((s, e) => s + n(e.cost), 0);
  const unreimbursed = t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((s, p) => s + n(p.amount), 0);
  const hours = t.minutes / 60;
  const staff = Math.round(hours * rate * 100) / 100;
  const costs = external + unreimbursed + staff;
  const profit = fee - costs;
  return { fee, external, staff, unreimbursed, hours, costs, profit, margin: fee > 0 ? Math.round((profit / fee) * 100) : null };
}
