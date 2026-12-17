import "server-only";
// تذكيرات التهيئة: خطوات حلّ موعدها أو تأخرت (ملخص لكل جهة مسؤولة)، ونهاية فترة التجربة دون قرار
import { db } from "./db";
import { formatDate } from "./format";
import { notify, sectionUsers } from "./notifications";
import { probationOpen } from "./onboarding";
import { ownerRecipients } from "./onboarding-server";
import { DAY_MS } from "./time";

export async function onboardingAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  // 1) خطوات حلّ موعدها اليوم أو تأخرت — تنبيه واحد لكل خطوة، مجمّع لكل مستلم
  const tasks = await db.employeeTask.findMany({
    where: { done: false, dueDate: { lte: today }, employee: { OR: [{ status: { not: "TERMINATED" } }, { lifecycleTasks: { some: { kind: "OFFBOARDING", done: false } } }] } },
    select: { id: true, owner: true, dueDate: true, employee: { select: { id: true, fullName: true, userId: true, manager: { select: { userId: true } } } } },
  });
  const who = tasks.length ? await ownerRecipients() : null;
  const box = new Map<string, { due: number; late: number; emps: Set<string> }>();
  for (const t of tasks) {
    const late = t.dueDate! < today;
    if (!(await once(`onb-${late ? "late" : "due"}:${t.id}`))) continue;
    for (const u of who!(t.owner, t.employee)) {
      const x = box.get(u) ?? { due: 0, late: 0, emps: new Set<string>() };
      if (late) x.late++; else x.due++;
      x.emps.add(t.employee.id);
      box.set(u, x);
    }
  }
  for (const [u, x] of box) {
    const parts = [x.late ? `متأخرة: ${x.late}` : "", x.due ? `مستحقة اليوم: ${x.due}` : ""].filter(Boolean).join("، ");
    await notify({ to: [u], kind: "HR", href: "/me/onboarding", title: `خطوات تهيئة بانتظارك — ${parts}`, body: x.emps.size > 1 ? `تخص ${x.emps.size} موظفين` : undefined });
    sent++;
  }
  // 2) فترة التجربة تنتهي خلال 14 يوماً (أو انتهت) دون قرار: المدير المباشر والموارد البشرية مرة لكل تاريخ نهاية
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, probationEnd: { gte: new Date(today.getTime() - 30 * DAY_MS), lte: new Date(today.getTime() + 14 * DAY_MS) } },
    select: { id: true, fullName: true, probationEnd: true, manager: { select: { userId: true } }, probationReviews: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, newEnd: true } } },
  });
  const hr = emps.length ? await sectionUsers("employees", "MANAGE") : [];
  for (const e of emps) {
    if (!probationOpen(e.probationEnd, e.probationReviews[0] ?? null)) continue;
    const key = e.probationEnd!.toISOString().slice(0, 10);
    const passed = e.probationEnd! < today;
    if (!(await once(`prob-${passed ? "over" : "soon"}:${e.id}:${key}`))) continue;
    const title = passed ? `انتهت فترة تجربة ${e.fullName} دون قرار مسجل` : `فترة تجربة ${e.fullName} تنتهي ${formatDate(e.probationEnd)}`;
    const body = "يرجى تسجيل القرار: تثبيت أو تمديد أو عدم تثبيت";
    const mgr = e.manager?.userId;
    if (mgr) await notify({ to: [mgr], kind: "HR", href: "/me/onboarding", title, body });
    const to = hr.filter((u) => u !== mgr);
    if (to.length) await notify({ to, kind: "HR", href: "/employees/onboarding?tab=probation",
      title, body });
    sent++;
  }
  return sent;
}
