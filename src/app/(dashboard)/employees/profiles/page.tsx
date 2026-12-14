import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BellRing, BookUser, FileBadge, FileSpreadsheet, Plane, Plus, Sparkles, UserCheck } from "lucide-react";
import { photoUrl } from "@/components/EmployeeAvatar";
import { empNo } from "@/components/EmployeeCard";
import OrgSquare from "@/components/clients/OrgSquare";
import OccasionsStrip from "@/components/OccasionsStrip";
import HrAlertsList from "@/components/HrAlertsList";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireSection } from "@/lib/auth";
import { arIn, arLookup } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { EMPLOYEE_STATUS_LABELS, initials, serviceText } from "@/lib/hr";
import { getOccasions } from "@/lib/occasions";
import { getHrAlerts } from "@/lib/hr-alerts";

type SP = { q?: string; dept?: string; status?: string };

const STATUS_DOT = { ACTIVE: "text-emerald-300", ON_LEAVE: "text-sky-300", SUSPENDED: "text-amber-300", TERMINATED: "text-rose-300" } as const;

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("employees");
  const sp = await searchParams;
  const ar = await arLookup(sp.q, ["Employee"]);
  const status = sp.status ?? "current";

  const and: Prisma.EmployeeWhereInput[] = [];
  if (sp.q) and.push({ OR: [
    { fullName: { contains: sp.q, mode: "insensitive" } }, { fullNameEn: { contains: sp.q, mode: "insensitive" } },
    { jobTitle: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }, ...arIn(ar, "Employee"),
    ...(can(user, "employees", "EDIT") ? [{ nationalId: { contains: sp.q } }] : []),
    ...(/\d/.test(sp.q) ? [{ number: Number(sp.q.replace(/\D/g, "")) || -1 }] : []),
  ] });
  if (sp.dept) and.push({ orgDepartment: sp.dept });
  if (status === "current") and.push({ status: { not: "TERMINATED" } });
  else if (status !== "all") and.push({ status: status as never });

  const [employees, depts, counts, alerts, occasions, newHires, openRequests, checklists] = await Promise.all([
    db.employee.findMany({
      where: { AND: and }, orderBy: [{ status: "asc" }, { fullName: "asc" }],
      include: { user: { select: { id: true } }, manager: { select: { fullName: true } }, position: { select: { title: true } } },
    }),
    db.employee.findMany({ where: { orgDepartment: { not: null } }, select: { orgDepartment: true }, distinct: ["orgDepartment"] }),
    db.employee.groupBy({ by: ["status"], _count: true }),
    getHrAlerts(),
    getOccasions(),
    db.employee.count({ where: { status: { not: "TERMINATED" }, hireDate: { gte: new Date(Date.now() - 90 * 86400000) } } }),
    db.hrRequest.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] } } }),
    db.employeeTask.groupBy({ by: ["employeeId"], where: { done: false }, _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const current = count("ACTIVE") + count("ON_LEAVE") + count("SUSPENDED");
  const alertsBy = new Map<string, number>();
  for (const a of alerts) alertsBy.set(a.employeeId, (alertsBy.get(a.employeeId) ?? 0) + 1);
  const openTasks = new Map(checklists.map((c) => [c.employeeId, c._count]));
  const chips: [string, string, number][] = [
    ["current", "الحاليون", current], ["ACTIVE", EMPLOYEE_STATUS_LABELS.ACTIVE, count("ACTIVE")], ["ON_LEAVE", EMPLOYEE_STATUS_LABELS.ON_LEAVE, count("ON_LEAVE")],
    ["SUSPENDED", EMPLOYEE_STATUS_LABELS.SUSPENDED, count("SUSPENDED")], ["TERMINATED", EMPLOYEE_STATUS_LABELS.TERMINATED, count("TERMINATED")], ["all", "الكل", current + count("TERMINATED")],
  ];
  const chipHref = (k: string) => `/employees/profiles?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.dept ? { dept: sp.dept } : {}), ...(k !== "current" ? { status: k } : {}) })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="سجل الموظفين" crumbs={[{ label: "الموظفين" }]}
        actions={<div className="flex flex-wrap gap-2">
          <Link href="/directory" className="btn-secondary"><BookUser size={16} /> دليل الموظفين</Link>
          <Link href="/employees/requests" className="btn-secondary"><FileBadge size={16} /> طلبات الموظفين{openRequests ? ` (${openRequests})` : ""}</Link>
          {can(user, "employees", "EDIT") && <Link href="/employees/import" className="btn-secondary"><FileSpreadsheet size={16} /> استيراد من Excel</Link>}
          {can(user, "employees", "EDIT") && <Link href="/employees/profiles/new" className="btn-primary"><Plus size={16} /> إضافة موظف</Link>}
        </div>} />

      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        <Kpi label="على رأس العمل" value={count("ACTIVE")} tone="text-emerald-300" icon={UserCheck} />
        <Kpi label="في إجازة" value={count("ON_LEAVE")} tone="text-sky-300" icon={Plane} />
        <Kpi label="انضموا خلال 90 يوماً" value={newHires} tone="text-gold-300" icon={Sparkles} hint={`من ${current} موظفاً حالياً`} />
        <Kpi label="تنبيهات خلال 60 يوماً" value={alerts.length} tone={alerts.length ? "text-amber-300" : "text-white"} icon={BellRing} />
      </div>

      <OccasionsStrip items={occasions} />

      {alerts.length > 0 && (
        <details className="card" open={alerts.length <= 5}>
          <summary className="cursor-pointer select-none p-4 font-semibold flex items-center gap-2">
            <BellRing size={18} className="text-amber-600" /> تنبيهات الموارد البشرية ({alerts.length})
          </summary>
          <div className="border-t border-neutral-100"><HrAlertsList alerts={alerts} /></div>
        </details>
      )}

      <SearchBox placeholder="الاسم، المسمى الوظيفي، الجوال، الرقم الوظيفي" defaultValue={sp.q}>
        {status !== "current" && <input type="hidden" name="status" value={status} />}
        <select name="dept" defaultValue={sp.dept ?? ""} className="input w-auto" aria-label="الإدارة">
          <option value="">جميع الإدارات</option>
          {depts.map((d) => <option key={d.orgDepartment} value={d.orgDepartment!}>{d.orgDepartment}</option>)}
        </select>
      </SearchBox>

      <div className="flex flex-wrap gap-2">
        {chips.map(([k, label, n]) => (
          <Link key={k} href={chipHref(k)} className={`rounded-full px-3 py-1.5 text-sm border ${status === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
            {label} <span className="tabular-nums opacity-70">({n})</span>
          </Link>
        ))}
      </div>

      {employees.length === 0 ? (
        <div className="card p-12 text-center text-neutral-500">
          {sp.q || sp.dept ? "لا توجد نتائج مطابقة" : "لا يوجد موظفون مسجّلون بعد — ابدأ بإضافة أول موظف"}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {employees.map((e) => (
            <OrgSquare key={e.id} href={`/employees/profiles/${e.id}`} name={e.fullName} code={empNo(e.number)} logo={photoUrl(e)} cover
              initials={initials(e.fullName)} tile="from-[#c9b38a] to-[#8a6d3b]" muted={e.status === "TERMINATED"}
              badge={<>
                {e.position && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold">{e.position.title}</span>}
                {(alertsBy.get(e.id) ?? 0) > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-navy-950"><BellRing size={11} /> {alertsBy.get(e.id)}</span>}
                {openTasks.get(e.id) ? <span className="rounded-full bg-navy-950/80 px-2 py-0.5 text-[11px] text-gold-300">مهام {openTasks.get(e.id)}</span> : null}
              </>}
              sub={[e.jobTitle, e.orgDepartment].filter(Boolean).join(" · ")}
              footer={<>
                <span className={STATUS_DOT[e.status]}>● {EMPLOYEE_STATUS_LABELS[e.status]}</span>
                <span className="text-navy-200">· {serviceText(e.hireDate, e.terminationDate ?? undefined)}</span>
              </>} />
          ))}
        </div>
      )}
    </div>
  );
}
