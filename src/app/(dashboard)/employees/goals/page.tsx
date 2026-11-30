import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Clock, Target, TrendingUp } from "lucide-react";
import { PctBar } from "@/components/hr/GoalParts";
import Badge from "@/components/ui/Badge";
import { MonthField } from "@/components/ui/DateField";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PLAN_STATUS_LABELS, PLAN_STATUS_STYLES, monthActuals, pctText, planPct } from "@/lib/goals";
import { currentMonthKey, monthLabel } from "@/lib/time";

export const metadata = { title: "الأهداف الشهرية" };

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ month?: string; dept?: string }> }) {
  const user = await requireUser();
  const hr = can(user, "employees", "EDIT");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, ...(hr ? (sp.dept ? { orgDepartment: sp.dept } : {}) : { managerId: user.employeeId ?? "__none__" }) },
    orderBy: [{ orgDepartment: "asc" }, { fullName: "asc" }],
    select: { id: true, fullName: true, jobTitle: true, orgDepartment: true, hireDate: true, userId: true, goalPlans: { where: { month }, include: { goals: true } } },
  });
  if (!hr && emps.length === 0) redirect("/me");
  const depts = hr ? (await db.employee.findMany({ where: { orgDepartment: { not: null } }, distinct: ["orgDepartment"], select: { orgDepartment: true } })).map((d) => d.orgDepartment!) : [];

  const rows = await Promise.all(emps.map(async (e) => {
    const plan = e.goalPlans[0];
    const pct = plan?.goals.length ? planPct(plan.goals, await monthActuals(e, month)) : null;
    return { e, plan, pct };
  }));
  const withGoals = rows.filter((r) => r.plan?.goals.length);
  const agreed = rows.filter((r) => r.plan?.status === "AGREED").length;
  const waiting = rows.filter((r) => r.plan?.status === "SENT").length;
  const avg = withGoals.length ? withGoals.reduce((s, r) => s + (r.pct ?? 0), 0) / withGoals.length : null;

  return (
    <div className="space-y-6">
      <PageHeader title="الأهداف الشهرية" crumbs={[{ label: "الموظفين", href: hr ? "/employees/profiles" : undefined }, { label: "الأهداف الشهرية" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="موظفون لديهم أهداف" value={`${withGoals.length} من ${rows.length}`} icon={Target} />
        <Kpi label="وافقوا على أهدافهم" value={agreed} tone="text-emerald-300" icon={CheckCircle2} />
        <Kpi label="بانتظار موافقة الموظف" value={waiting} tone={waiting ? "text-amber-300" : "text-white"} icon={Clock} />
        <Kpi label="متوسط الإنجاز" value={pctText(avg)} tone="text-gold-300" icon={TrendingUp} hint={monthLabel(month)} />
      </div>

      <form className="card p-4 flex flex-wrap items-end gap-3 text-sm">
        <div className="space-y-1"><span className="text-neutral-600">الشهر</span><MonthField name="month" defaultValue={month} /></div>
        {hr && (
          <label className="space-y-1"><span className="block text-neutral-600">الإدارة</span>
            <select name="dept" defaultValue={sp.dept ?? ""} className="input w-auto"><option value="">كل الإدارات</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
          </label>
        )}
        <button className="btn-secondary">عرض</button>
      </form>

      <div className="card p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا يوجد موظفون</p> : (
          <ul className="divide-y divide-neutral-100">
            {rows.map(({ e, plan, pct }) => (
              <li key={e.id}>
                <Link href={`/employees/goals/${e.id}?month=${month}`} className="grid gap-2 p-4 hover:bg-neutral-50 sm:grid-cols-[1fr_auto_220px] sm:items-center">
                  <span className="min-w-0">
                    <span className="block font-semibold text-navy-900">{e.fullName}</span>
                    <span className="block text-xs text-neutral-500">{[e.jobTitle, e.orgDepartment].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span>{plan?.goals.length ? <Badge className={PLAN_STATUS_STYLES[plan.status]}>{PLAN_STATUS_LABELS[plan.status]} · {plan.goals.length} أهداف</Badge> : <Badge className="bg-neutral-100 text-neutral-500 ring-neutral-200">لا توجد أهداف</Badge>}</span>
                  {plan?.goals.length ? <PctBar pct={pct} /> : <span className="text-sm text-brand-700">+ وضع أهداف</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-navy-200">إنجاز الأهداف الشهرية يمثّل 50% من درجة تقييم الأداء في الفترة، والمعايير السبعة 50%.</p>
    </div>
  );
}
