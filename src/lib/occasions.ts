// مناسبات الموظفين: أعياد الميلاد، ذكرى التعيين، والموظفون الجدد (خلال 30 يوماً)
import "server-only";
import { db } from "./db";
import { DAY_MS, riyadhToday } from "./time";

export type Occasion = {
  kind: "birthday" | "anniversary" | "new";
  employee: { id: string; fullName: string; jobTitle: string; photoKey: string | null; photoUpdatedAt: Date | null };
  date: Date; // تاريخ المناسبة القادم (أو تاريخ الالتحاق للجدد)
  days: number; // بعد كم يوم (0 = اليوم، سالب للجدد = منذ)
  years?: number;
};

function nextOccurrence(d: Date, today: Date) {
  let y = today.getUTCFullYear();
  let n = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
  if (n < today) n = new Date(Date.UTC(++y, d.getUTCMonth(), d.getUTCDate()));
  return n;
}

export async function getOccasions(windowDays = 30): Promise<Occasion[]> {
  const today = riyadhToday();
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" } },
    select: { id: true, fullName: true, jobTitle: true, photoKey: true, photoUpdatedAt: true, birthDate: true, hireDate: true },
  });
  const out: Occasion[] = [];
  for (const e of emps) {
    const employee = { id: e.id, fullName: e.fullName, jobTitle: e.jobTitle, photoKey: e.photoKey, photoUpdatedAt: e.photoUpdatedAt };
    if (e.birthDate) {
      const n = nextOccurrence(e.birthDate, today);
      const days = Math.round((n.getTime() - today.getTime()) / DAY_MS);
      if (days <= windowDays) out.push({ kind: "birthday", employee, date: n, days });
    }
    const hire = new Date(Date.UTC(e.hireDate.getUTCFullYear(), e.hireDate.getUTCMonth(), e.hireDate.getUTCDate()));
    const since = Math.round((today.getTime() - hire.getTime()) / DAY_MS);
    if (since >= 0 && since <= windowDays) out.push({ kind: "new", employee, date: hire, days: -since });
    const n = nextOccurrence(hire, today);
    const years = n.getUTCFullYear() - hire.getUTCFullYear();
    const days = Math.round((n.getTime() - today.getTime()) / DAY_MS);
    if (years >= 1 && days <= windowDays) out.push({ kind: "anniversary", employee, date: n, days, years });
  }
  return out.sort((a, b) => a.days - b.days);
}
