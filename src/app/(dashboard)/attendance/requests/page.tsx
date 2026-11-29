import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { CorrectionForm, MissionForm, OvertimeForm, RequestCard, type ReqRow, correctionRow, missionRow, overtimeRow } from "@/components/attendance/parts";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import { can, requireUser } from "@/lib/auth";
import { canDecideAtt } from "@/lib/attendance-requests";
import { db } from "@/lib/db";
import { dateKey, riyadhToday } from "@/lib/time";

export const metadata = { title: "طلبات الحضور" };

const INC = {
  employee: { select: { id: true, fullName: true, userId: true, manager: { select: { userId: true } } } },
  decidedBy: { select: { name: true } },
} as const;

// الطلبات والموافقات: لمسؤولي الحضور (كل الموظفين) وللمدير المباشر (فريقه)
export default async function AttendanceRequests({ searchParams }: { searchParams: Promise<{ tab?: string; show?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = can(user, "attendance");
  const team = user.employeeId ? await db.employee.count({ where: { managerId: user.employeeId } }) : 0;
  if (!view && team === 0) redirect("/attendance/mine");
  const scope = view ? {} : { employee: { managerId: user.employeeId } };
  const history = sp.show === "all";
  const status = history ? {} : { status: "PENDING" as const };
  const where = { ...scope, ...status };

  const [corr, mis, ot, counts] = await Promise.all([
    db.attendanceCorrection.findMany({ where: where as Prisma.AttendanceCorrectionWhereInput, include: INC, orderBy: { createdAt: "desc" }, take: 200 }),
    db.attendanceMission.findMany({ where: where as Prisma.AttendanceMissionWhereInput, include: INC, orderBy: { createdAt: "desc" }, take: 200 }),
    db.overtimeRequest.findMany({ where: where as Prisma.OvertimeRequestWhereInput, include: INC, orderBy: { createdAt: "desc" }, take: 200 }),
    Promise.all([
      db.attendanceCorrection.count({ where: { ...scope, status: "PENDING" } as Prisma.AttendanceCorrectionWhereInput }),
      db.attendanceMission.count({ where: { ...scope, status: "PENDING" } as Prisma.AttendanceMissionWhereInput }),
      db.overtimeRequest.count({ where: { ...scope, status: "PENDING" } as Prisma.OvertimeRequestWhereInput }),
    ]),
  ]);
  const tabs = [
    { key: "corrections", label: "تصحيح البصمة", count: counts[0] },
    { key: "missions", label: "المأموريات والعمل عن بُعد", count: counts[1] },
    { key: "overtime", label: "العمل الإضافي", count: counts[2] },
  ];
  const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : "corrections";
  const decide = (r: ReqRow, e: { id: string; manager: { userId: string | null } | null }): ReqRow => ({ ...r, canDecide: canDecideAtt(user, e) });
  const rows: ReqRow[] = tab === "corrections" ? corr.map((c) => decide(correctionRow(c), c.employee))
    : tab === "missions" ? mis.map((m) => decide(missionRow(m), m.employee))
    : ot.map((o) => decide(overtimeRow(o), o.employee));
  const editor = can(user, "attendance", "EDIT");
  const employees = editor ? await db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }) : undefined;
  const today = dateKey(riyadhToday());
  const base = `/attendance/requests?tab=${tab}`;

  return (
    <div className="space-y-6">
      <PageHeader title="الطلبات والموافقات" crumbs={[{ label: "الحضور والانصراف", href: view ? "/attendance/today" : undefined }, { label: "الطلبات" }]} />
      <Tabs base="/attendance/requests" current={tab} tabs={tabs} />
      <div className="flex flex-wrap items-center gap-2">
        <a href={base} className={`rounded-full px-3 py-1.5 text-sm border ${!history ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100"}`}>بانتظار القرار</a>
        <a href={`${base}&show=all`} className={`rounded-full px-3 py-1.5 text-sm border ${history ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100"}`}>كل الطلبات</a>
        <span className="text-xs text-navy-200">{view ? "طلبات كل الموظفين" : "طلبات فريقك المباشر"}</span>
      </div>

      {editor && (
        <Collapsible label={`تقديم طلب نيابةً عن موظف (${tabs.find((t) => t.key === tab)!.label})`}>
          {tab === "corrections" ? <CorrectionForm employees={employees} today={today} />
            : tab === "missions" ? <MissionForm employees={employees} today={today} />
            : <OvertimeForm employees={employees} today={today} />}
        </Collapsible>
      )}

      <div className="card">
        {rows.length === 0
          ? <p className="p-8 text-center text-neutral-500">{history ? "لا توجد طلبات" : "لا توجد طلبات بانتظار القرار"}</p>
          : <ul className="divide-y divide-neutral-100">{rows.map((r) => <RequestCard key={r.id} r={r} />)}</ul>}
      </div>
    </div>
  );
}
