import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { AdvanceRequestForm, AdvanceRow, RecordAdvanceForm } from "@/components/hr/AdvanceParts";
import Link from "next/link";
import { CalendarClock, HandCoins, Inbox, Wallet } from "lucide-react";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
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
      <PageHeader title="السلف على الراتب" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "السلف على الراتب" }]} />

      {hr && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="بانتظار إجرائي" value={queueCount} tone={queueCount ? "text-amber-300" : "text-white"} icon={Inbox} />
          <Kpi label="سلف جارية" value={active.length} tone="text-sky-300" icon={HandCoins} />
          <Kpi label="إجمالي المتبقي على الموظفين" value={formatSAR(outstanding)} tone="text-gold-300" icon={Wallet} />
          <Kpi label={`أقساط ${monthLabel(month)}`} value={formatSAR(dueThisMonth)} tone="text-emerald-300" icon={CalendarClock} hint="تُخصم من مسير الشهر" />
        </div>
      )}

      {hr && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Collapsible label="طلب سلفة نيابةً عن موظف"><AdvanceRequestForm employees={employees} /></Collapsible>
          <Collapsible label="تسجيل سلفة قائمة أو مصروفة مباشرة"><RecordAdvanceForm employees={employees} startMonth={startMonth} /></Collapsible>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {([["queue", `بانتظار إجرائي${queueCount ? ` (${queueCount})` : ""}`], ...(hr ? [["active", `الجارية (${active.length})`], ["settled", "المسددة"]] : []), ["all", "الكل"]] as [string, string][]).map(([k, l]) => (
          <Link key={k} href={`/employees/advances?tab=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${tab === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
        ))}
      </div>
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
