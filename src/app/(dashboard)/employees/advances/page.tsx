import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { AdvanceRequestForm, AdvanceRow, RecordAdvanceForm } from "@/components/hr/AdvanceParts";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import Tabs from "@/components/ui/Tabs";
import { arIn, arLookup } from "@/lib/ar-search";
import { advanceQueueWhere, canApproveAdvance, defaultStartMonth, remainingOf } from "@/lib/advances";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { currentMonthKey, monthLabel } from "@/lib/time";

export const metadata = { title: "السلف على الراتب" };
type SP = { tab?: string; q?: string };
const INCLUDE = { employee: { select: { id: true, fullName: true, jobTitle: true } }, repayments: { select: { amount: true, payslipId: true } } } as const;

export default async function AdvancesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const hr = canApproveAdvance(user);
  const queueWhere = advanceQueueWhere(user);
  const queueCount = await db.salaryAdvance.count({ where: queueWhere });
  // المدير المباشر بلا صلاحية الموارد البشرية يرى طلبات فريقه فقط
  if (!hr && queueCount === 0 && !(await db.salaryAdvance.count({ where: { employee: { manager: { userId: user.id } } } }))) redirect("/me");

  const sp = await searchParams;
  const tab = ["queue", "active", "settled", "all"].includes(sp.tab ?? "") ? sp.tab! : queueCount ? "queue" : hr ? "active" : "all";
  const q = sp.q?.trim();
  const ar = await arLookup(q, ["Employee"]);
  const scope: Prisma.SalaryAdvanceWhereInput = hr ? {} : { employee: { manager: { userId: user.id } } };
  const search: Prisma.SalaryAdvanceWhereInput = q ? { OR: [{ employee: { fullName: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Employee", "employeeId"), ...(Number(q.replace(/\D/g, "")) ? [{ number: Number(q.replace(/\D/g, "")) }] : [])] } : {};
  const byTab: Record<string, Prisma.SalaryAdvanceWhereInput> = {
    queue: queueWhere, active: { status: "ACTIVE" }, settled: { status: "SETTLED" }, all: {},
  };
  const month = currentMonthKey();
  const [rows, active, employees, startMonth] = await Promise.all([
    db.salaryAdvance.findMany({ where: { AND: [scope, byTab[tab], search] }, include: INCLUDE, orderBy: { createdAt: "desc" }, take: 300 }),
    hr ? db.salaryAdvance.findMany({ where: { status: "ACTIVE" }, include: { repayments: { select: { amount: true, payslipId: true } } } }) : [],
    hr ? db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }) : [],
    defaultStartMonth(),
  ]);
  const outstanding = active.reduce((s, a) => s + remainingOf(a), 0);
  const dueThisMonth = active.reduce((s, a) => s + (a.startMonth && a.startMonth <= month && !a.skipMonths.includes(month) ? Math.min(Number(a.installmentAmount ?? 0), remainingOf(a)) : 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="السلف على الراتب" crumbs={[{ label: "الموظفين" }, { label: "السلف" }]} />

      {hr && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card-dark p-4"><div className="text-sm text-navy-100">بانتظار إجرائي</div><div className="stat-value text-white">{queueCount}</div></div>
          <div className="card-dark p-4"><div className="text-sm text-navy-100">سلف جارية</div><div className="stat-value text-white">{active.length}</div><div className="text-xs font-semibold text-gold-300 tabular-nums">المتبقي {formatSAR(outstanding)}</div></div>
          <div className="card-dark p-4"><div className="text-sm text-navy-100">أقساط {monthLabel(month)}</div><div className="stat-value text-white tabular-nums">{formatSAR(dueThisMonth)}</div></div>
        </div>
      )}

      {hr && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Collapsible label="طلب سلفة نيابةً عن موظف"><AdvanceRequestForm employees={employees} /></Collapsible>
          <Collapsible label="تسجيل سلفة قائمة أو مصروفة مباشرة"><RecordAdvanceForm employees={employees} startMonth={startMonth} /></Collapsible>
        </div>
      )}

      <Tabs base="/employees/advances" current={tab} tabs={[
        { key: "queue", label: "بانتظار إجرائي", count: queueCount },
        ...(hr ? [{ key: "active", label: "الجارية", count: active.length }, { key: "settled", label: "المسددة" }] : []),
        { key: "all", label: "الكل" },
      ]} />
      <SearchBox placeholder="اسم الموظف أو رقم السلفة" defaultValue={q}>
        <input type="hidden" name="tab" value={tab} />
      </SearchBox>

      <div className="card p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد سلف</p> : (
          <ul className="divide-y divide-neutral-100">{rows.map((a) => <AdvanceRow key={a.id} a={a} />)}</ul>
        )}
      </div>
      <p className="text-xs text-navy-200">تُخصم الأقساط تلقائياً عند إنشاء مسير الرواتب أو إعادة حسابه، وتُسجَّل كمسددة عند اعتماد المسير.</p>
    </div>
  );
}
