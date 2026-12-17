// خطوات التهيئة وإنهاء الخدمة المطلوبة مني: كمدير مباشر، أو كموظف جديد، أو كجهة (الموارد البشرية، التقنية، الشؤون الإدارية، الحسابات)
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import ProbationForm from "@/components/hr/ProbationForm";
import Collapsible from "@/components/ui/Collapsible";
import { OWNER_LABELS, OWNER_STYLES, probationOpen, stepsLabel, taskState } from "@/lib/onboarding";
import { myTasksWhere } from "@/lib/onboarding-server";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { toggleTask } from "@/app/(dashboard)/employees/hr-actions";

export const metadata = { title: "مهامي في التهيئة" };

export default async function MyOnboardingPage() {
  const user = await requireUser();
  const today = riyadhToday();
  const tasks = await db.employeeTask.findMany({
    where: { ...myTasksWhere(user), employee: { status: { not: "TERMINATED" } } },
    select: { id: true, title: true, kind: true, owner: true, dueDate: true, done: true, employee: { select: { id: true, fullName: true, userId: true } } },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { order: "asc" }],
    take: 300,
  });
  // قوائم إنهاء الخدمة تبقى للموظف المغادر حتى يُنهى ملفه؛ نعرضها أيضاً
  const offboarding = await db.employeeTask.findMany({
    where: { ...myTasksWhere(user), kind: "OFFBOARDING", employee: { status: "TERMINATED" } },
    select: { id: true, title: true, kind: true, owner: true, dueDate: true, done: true, employee: { select: { id: true, fullName: true, userId: true } } },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }], take: 100,
  });
  const all = [...tasks, ...offboarding];
  // فترة تجربة مرؤوسيّ المباشرين: القرار للمدير قبل نهايتها
  const reports = (await db.employee.findMany({
    where: { manager: { userId: user.id }, status: { not: "TERMINATED" }, probationEnd: { gte: new Date(today.getTime() - 30 * DAY_MS), lte: new Date(today.getTime() + 30 * DAY_MS) } },
    select: { id: true, fullName: true, hireDate: true, probationEnd: true, probationReviews: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, newEnd: true } } },
    orderBy: { probationEnd: "asc" },
  })).filter((r) => probationOpen(r.probationEnd, r.probationReviews[0] ?? null));
  const groups = new Map<string, { name: string; id: string; self: boolean; items: typeof all }>();
  for (const t of all) {
    const g = groups.get(t.employee.id) ?? { name: t.employee.fullName, id: t.employee.id, self: t.employee.userId === user.id, items: [] };
    g.items.push(t);
    groups.set(t.employee.id, g);
  }
  const hrView = can(user, "employees", "EDIT");
  const late = all.filter((t) => taskState(t, today) === "late").length;

  return (
    <div className="space-y-6">
      <PageHeader title="مهامي في التهيئة" subtitle={all.length ? `${stepsLabel(all.length)} بانتظارك${late ? ` — منها ${late} متأخرة` : ""}` : undefined}
        crumbs={[{ label: "الخدمات الذاتية", href: "/me" }, { label: "مهامي في التهيئة" }]} />
      {reports.map((r) => (
        <section key={r.id} className="card p-5 space-y-2 ring-2 ring-gold-400">
          <h2 className="font-semibold">فترة تجربة {r.fullName} تنتهي {formatDate(r.probationEnd)}</h2>
          <p className="text-xs text-neutral-600">بصفتك المدير المباشر، سجّل قرارك قبل نهايتها: تثبيت، أو تمديد (حتى 180 يوماً من المباشرة)، أو عدم تثبيت مع ذكر الأسباب.</p>
          <Collapsible label="تسجيل القرار" defaultOpen={r.probationEnd! <= new Date(today.getTime() + 14 * DAY_MS)}><ProbationForm employeeId={r.id} hireDate={r.hireDate} /></Collapsible>
        </section>
      ))}
      {[...groups.values()].map((g) => (
        <section key={g.id} className="card p-5 space-y-2">
          <h2 className="font-semibold">{g.self ? "خطواتك كموظف جديد" : <>{g.items[0].kind === "OFFBOARDING" ? "إنهاء خدمة" : "تهيئة"} {g.name}</>}</h2>
          <ul className="divide-y divide-neutral-100">
            {g.items.map((t) => {
              const st = taskState(t, today);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                  <form action={toggleTask}>
                    <input type="hidden" name="taskId" value={t.id} />
                    <button aria-label={`تم: ${t.title}`} className="grid size-6 place-items-center rounded-md border-2 border-neutral-300 hover:border-emerald-500" />
                  </form>
                  <span className="min-w-0 flex-1 text-sm">{t.title}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${OWNER_STYLES[t.owner]}`}>{OWNER_LABELS[t.owner]}</span>
                  {t.dueDate && <span className={`text-xs ${st === "late" ? "font-semibold text-red-700" : st === "today" ? "font-semibold text-gold-700" : "text-neutral-500"}`}>{st === "late" ? "متأخرة · " : st === "today" ? "اليوم · " : ""}{formatDate(t.dueDate)}</span>}
                </li>
              );
            })}
          </ul>
          {!g.self && hrView && <Link href={`/employees/profiles/${g.id}?tab=lifecycle`} prefetch={false} className="text-xs link">القائمة كاملة في ملف الموظف</Link>}
        </section>
      ))}
      {all.length === 0 && reports.length === 0 && <div className="card p-8 text-center text-neutral-500">لا توجد خطوات تهيئة مطلوبة منك الآن.</div>}
    </div>
  );
}
