// خطة سداد الفاتورة بالأقساط (بلا اعتماد على الخادم): التوليد وتوزيع المدفوع وحالة كل قسط
import { num } from "./invoices";

type Money = Parameters<typeof num>[0];
export type PlanEvery = "month" | "2weeks" | "week";
export const EVERY_LABELS: Record<PlanEvery, string> = { month: "شهرياً", "2weeks": "كل أسبوعين", week: "أسبوعياً" };

export type InstState = "PAID" | "PARTIAL" | "TODAY" | "OVERDUE" | "UPCOMING";
export const INST_LABELS: Record<InstState, string> = {
  PAID: "مدفوع", PARTIAL: "مدفوع جزئياً", TODAY: "يستحق اليوم", OVERDUE: "متأخر", UPCOMING: "قادم",
};
export const INST_STYLES: Record<InstState, string> = {
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PARTIAL: "bg-amber-50 text-amber-800 ring-amber-200",
  TODAY: "bg-amber-50 text-amber-800 ring-amber-200",
  OVERDUE: "bg-rose-50 text-rose-700 ring-rose-200",
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
};

const cents = (v: Money) => Math.round(num(v) * 100);

/** إضافة أشهر مع تثبيت اليوم في آخر الشهر إن لم يوجد (31 يناير ← 28/29 فبراير) */
export function addMonths(d: Date, n: number) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
}

/** أقساط متساوية (فرق الهللات على القسط الأخير)، مع دفعة أولى اختيارية تكون القسط الأول */
export function buildPlan(net: number, count: number, firstDue: Date, every: PlanEvery, down = 0) {
  const total = Math.round(net * 100), first = Math.round(down * 100);
  const rest = total - first, n = first > 0 ? count - 1 : count;
  const each = Math.floor(rest / n);
  const out: { seq: number; dueOn: Date; amount: number }[] = [];
  for (let k = 0; k < count; k++) {
    const dueOn = every === "month" ? addMonths(firstDue, k) : new Date(firstDue.getTime() + k * (every === "week" ? 7 : 14) * 86400000);
    let c: number;
    if (first > 0 && k === 0) c = first;
    else c = k === count - 1 ? rest - each * (n - 1) : each;
    out.push({ seq: k + 1, dueOn, amount: c / 100 });
  }
  return out;
}

export type InstRow = { id: string; seq: number; dueOn: Date; amount: number; paidPart: number; remaining: number; state: InstState };

/** يوزَّع المدفوع على الأقساط بالترتيب: الأقدم يُسدَّد أولاً */
export function allocate(insts: { id: string; seq: number; dueOn: Date; amount: Money }[], paid: Money, today: Date): InstRow[] {
  let left = cents(paid);
  return [...insts].sort((a, b) => a.seq - b.seq).map((i) => {
    const amt = cents(i.amount), part = Math.max(0, Math.min(amt, left));
    left -= part;
    const rem = amt - part;
    const state: InstState = rem <= 0 ? "PAID"
      : i.dueOn < today ? "OVERDUE"
      : i.dueOn.getTime() === today.getTime() ? "TODAY"
      : part > 0 ? "PARTIAL" : "UPCOMING";
    return { id: i.id, seq: i.seq, dueOn: i.dueOn, amount: amt / 100, paidPart: part / 100, remaining: rem / 100, state };
  });
}

/** المتأخر من الخطة وأقدم قسط متأخر والقسط القادم */
export function planStatus(rows: InstRow[]) {
  const late = rows.filter((r) => r.state === "OVERDUE");
  const next = rows.find((r) => r.remaining > 0 && r.state !== "OVERDUE") ?? null;
  return {
    overdue: late.reduce((s, r) => s + Math.round(r.remaining * 100), 0) / 100,
    oldestLate: late[0]?.dueOn ?? null,
    next,
  };
}

/** صافي الفاتورة المطلوب أن تساويه الخطة (الإجمالي + المدين − الدائن) */
export const planNet = (i: { total: Money; credited: Money; debited?: Money }) => (cents(i.total) + cents(i.debited) - cents(i.credited)) / 100;
export const planSum = (insts: { amount: Money }[]) => insts.reduce((s, i) => s + cents(i.amount), 0) / 100;
