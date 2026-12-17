// التهيئة وإنهاء الخدمة: تقدّم قوائم الموظفين الجدد والمغادرين، والمتأخر لكل جهة، وقرارات فترة التجربة
import Link from "next/link";
import type { TaskOwner } from "@prisma/client";
import { AlertTriangle, CalendarClock, CheckCircle2, UserPlus } from "lucide-react";
import EmployeeAvatar from "@/components/EmployeeAvatar";
import ProbationForm from "@/components/hr/ProbationForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DECISION_LABELS, OWNER_LABELS, OWNER_STYLES, probationOpen, taskState } from "@/lib/onboarding";
import { DAY_MS, riyadhToday } from "@/lib/time";

export const metadata = { title: "التهيئة وفترة التجربة" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireSection("employees");
  const tab = (await searchParams).tab === "off" ? "off" : (await searchParams).tab === "probation" ? "probation" : "on";
  const kind = tab === "off" ? "OFFBOARDING" : "ONBOARDING";
  const today = riyadhToday();
  const since = new Date(today.getTime() - 30 * DAY_MS);
  const edit = can(user, "employees", "EDIT");

  const [emps, probation] = await Promise.all([
    db.employee.findMany({
      where: { lifecycleTasks: { some: { kind, OR: [{ done: false }, { doneAt: { gte: since } }] } } },
      select: {
        id: true, fullName: true, jobTitle: true, hireDate: true, status: true, probationEnd: true,
        lifecycleTasks: { where: { kind }, select: { id: true, title: true, done: true, dueDate: true, owner: true } },
      },
      orderBy: { hireDate: "desc" },
    }),
    db.employee.findMany({
      where: { status: { not: "TERMINATED" }, probationEnd: { gte: new Date(today.getTime() - 60 * DAY_MS) } },
      select: { id: true, fullName: true, jobTitle: true, hireDate: true, probationEnd: true, manager: { select: { fullName: true, userId: true } },
        probationReviews: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, newEnd: true, createdAt: true, notes: true } } },
      orderBy: { probationEnd: "asc" },
    }),
  ]);
  const rows = emps.map(({ lifecycleTasks, ...rest }) => {
    const e = { ...rest, tasks: lifecycleTasks };
    const done = e.tasks.filter((t) => t.done).length;
    const late = e.tasks.filter((t) => taskState(t, today) === "late");
    const pending = e.tasks.filter((t) => !t.done);
    const byOwner = Object.entries(pending.reduce((m, t) => ({ ...m, [t.owner]: (m[t.owner] ?? 0) + 1 }), {} as Record<string, number>)) as [TaskOwner, number][];
    const next = pending.filter((t) => t.dueDate).sort((a, b) => +a.dueDate! - +b.dueDate!)[0];
    return { e, done, total: e.tasks.length, late, byOwner, next };
  });
  const lateAll = rows.flatMap((r) => r.late);
  const lateByOwner = Object.entries(lateAll.reduce((m, t) => ({ ...m, [t.owner]: (m[t.owner] ?? 0) + 1 }), {} as Record<string, number>)) as [TaskOwner, number][];
  const probOpen = probation.filter((p) => probationOpen(p.probationEnd, p.probationReviews[0] ?? null));
  const probSoon = probOpen.filter((p) => p.probationEnd! <= new Date(today.getTime() + 14 * DAY_MS));
  const daysLeft = (d: Date) => Math.round((d.getTime() - today.getTime()) / DAY_MS);

  return (
    <div className="space-y-6">
      <PageHeader title="التهيئة وفترة التجربة" subtitle="كل خطوة لها مسؤول وموعد — من أول يوم حتى التثبيت، ومن الاستقالة حتى إخلاء الطرف"
        crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "التهيئة وفترة التجربة" }]}
        actions={can(user, "employees", "MANAGE") ? <Link href="/employees/onboarding/templates" prefetch={false} className="btn-secondary">تخصيص القوائم</Link> : undefined} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label={kind === "ONBOARDING" ? "قيد التهيئة" : "قيد إنهاء الخدمة"} value={rows.filter((r) => r.done < r.total).length} icon={UserPlus} />
        <Kpi label="خطوات متأخرة" value={lateAll.length} tone={lateAll.length ? "text-rose-300" : "text-white"} icon={AlertTriangle} />
        <Kpi label="تجربة تنتهي خلال 14 يوماً" value={probSoon.length} hint="دون قرار" tone={probSoon.length ? "text-gold-300" : "text-white"} icon={CalendarClock} />
        <Kpi label="اكتملت قوائمهم" value={rows.filter((r) => r.total && r.done === r.total).length} hint="آخر 30 يوماً" icon={CheckCircle2} />
      </div>
      <Tabs base="/employees/onboarding" current={tab} tabs={[
        { key: "on", label: "التهيئة" }, { key: "probation", label: "فترة التجربة", count: probOpen.length }, { key: "off", label: "إنهاء الخدمة" },
      ]} />

      {tab !== "probation" && (
        <>
          {lateByOwner.length > 0 && (
            <div className="card flex flex-wrap items-center gap-2 p-4 text-sm">
              <b>المتأخر حسب الجهة:</b>
              {lateByOwner.map(([o, n]) => <span key={o} className={`rounded-full px-2.5 py-0.5 text-xs ${OWNER_STYLES[o]}`}>{OWNER_LABELS[o]}: {n}</span>)}
            </div>
          )}
          <section className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>الموظف</th><th>{kind === "ONBOARDING" ? "المباشرة" : "الحالة"}</th><th>التقدم</th><th>بانتظار</th><th>الخطوة التالية</th></tr></thead>
              <tbody>
                {rows.map(({ e, done, total, late, byOwner, next }) => (
                  <tr key={e.id}>
                    <td><Link href={`/employees/profiles/${e.id}?tab=lifecycle`} prefetch={false} className="flex items-center gap-2"><EmployeeAvatar name={e.fullName} size="sm" /><span><b className="link">{e.fullName}</b><span className="block text-xs text-neutral-500">{e.jobTitle}</span></span></Link></td>
                    <td className="text-xs">{kind === "ONBOARDING" ? formatDate(e.hireDate) : e.status === "TERMINATED" ? "انتهت الخدمة" : "قيد الإنهاء"}</td>
                    <td className="min-w-40">
                      <div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div><span className="text-xs tabular-nums">{done}/{total}</span></div>
                      {late.length > 0 && <div className="mt-0.5 text-xs font-semibold text-red-700">{late.length} متأخرة</div>}
                    </td>
                    <td><div className="flex flex-wrap gap-1">{byOwner.map(([o, n]) => <span key={o} className={`rounded-full px-2 py-0.5 text-[11px] ${OWNER_STYLES[o]}`}>{OWNER_LABELS[o]} {n}</span>)}</div></td>
                    <td className="text-xs">{next ? <><span className="block">{next.title}</span><span className={taskState(next, today) === "late" ? "font-semibold text-red-700" : "text-neutral-500"}>{formatDate(next.dueDate)}</span></> : done === total ? <span className="text-emerald-700">اكتملت ✓</span> : "—"}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-neutral-500">لا توجد قوائم {kind === "ONBOARDING" ? "تهيئة" : "إنهاء خدمة"} جارية. تبدأ القائمة من ملف الموظف (تبويب «التهيئة وإنهاء الخدمة») أو تلقائياً عند التعيين من التوظيف.</td></tr>}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === "probation" && (
        <section className="space-y-3">
          <p className="text-sm text-neutral-600">فترة التجربة 90 يوماً، ويجوز تمديدها باتفاق مكتوب على ألا تزيد على 180 يوماً (المادة 53 من نظام العمل). يُبلَّغ المدير المباشر قبل نهايتها بأسبوعين.</p>
          {probation.map((p) => {
            const last = p.probationReviews[0];
            const open = probationOpen(p.probationEnd, last ?? null);
            const left = daysLeft(p.probationEnd!);
            const mayDecide = edit || p.manager?.userId === user.id;
            return (
              <div key={p.id} className={`card p-4 space-y-3 ${open && left <= 14 ? "ring-2 ring-gold-400" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/employees/profiles/${p.id}`} prefetch={false} className="flex items-center gap-2"><EmployeeAvatar name={p.fullName} size="sm" /><span><b className="link">{p.fullName}</b><span className="block text-xs text-neutral-500">{p.jobTitle}{p.manager ? ` · المدير: ${p.manager.fullName}` : ""}</span></span></Link>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>المباشرة {formatDate(p.hireDate)} · نهاية التجربة <b>{formatDate(p.probationEnd)}</b></span>
                    {open ? <span className={`rounded-full px-2.5 py-0.5 text-xs ${left < 0 ? "bg-rose-50 text-rose-700" : left <= 14 ? "bg-gold-100 text-navy-900" : "bg-neutral-100 text-neutral-600"}`}>{left < 0 ? `انتهت منذ ${-left} يوماً دون قرار` : left === 0 ? "تنتهي اليوم" : `باقي ${left} يوماً`}</span>
                      : last && <span className={`rounded-full px-2.5 py-0.5 text-xs ${DECISION_LABELS[last.decision].cls}`}>{DECISION_LABELS[last.decision].label} · {formatDate(last.createdAt)}</span>}
                  </div>
                </div>
                {last?.notes && <p className="text-xs text-neutral-600">{last.notes}</p>}
                {open && mayDecide && <Collapsible label="تسجيل القرار"><ProbationForm employeeId={p.id} hireDate={p.hireDate} /></Collapsible>}
              </div>
            );
          })}
          {probation.length === 0 && <div className="card p-8 text-center text-neutral-500">لا يوجد موظفون في فترة التجربة حالياً.</div>}
        </section>
      )}
    </div>
  );
}
