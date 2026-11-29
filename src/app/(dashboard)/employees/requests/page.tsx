import Link from "next/link";
import { HrRequestForm, HrRequestRow } from "@/components/hr/HrParts";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { HR_TYPE_LABELS } from "@/lib/hr-requests";
import { CheckCircle2, Clock, FileBadge, Inbox } from "lucide-react";

export const metadata = { title: "طلبات الموظفين" };

const FILTERS: [string, string][] = [["open", "المفتوحة"], ["PENDING", "الجديدة"], ["IN_PROGRESS", "قيد التنفيذ"], ["COMPLETED", "المكتملة"], ["all", "الكل"]];

export default async function HrRequestsPage({ searchParams }: { searchParams: Promise<{ f?: string; type?: string }> }) {
  const user = await requireSection("employees");
  const sp = await searchParams;
  const manage = can(user, "employees", "EDIT");
  const f = sp.f ?? "open";
  const statusWhere = f === "open" ? { status: { in: ["PENDING" as const, "IN_PROGRESS" as const] } } : f === "all" ? {} : { status: f as never };
  const typeWhere = sp.type && sp.type in HR_TYPE_LABELS ? { type: sp.type as never } : {};
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const [reqs, pending, progress, doneMonth, employees] = await Promise.all([
    db.hrRequest.findMany({
      where: { ...statusWhere, ...typeWhere }, orderBy: { createdAt: "desc" }, take: 200,
      include: { employee: { select: { id: true, fullName: true } }, handledBy: { select: { name: true } } },
    }),
    db.hrRequest.count({ where: { status: "PENDING" } }),
    db.hrRequest.count({ where: { status: "IN_PROGRESS" } }),
    db.hrRequest.count({ where: { status: "COMPLETED", handledAt: { gte: monthStart } } }),
    manage ? db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }) : undefined,
  ]);
  const href = (k: string) => `/employees/requests?${new URLSearchParams({ ...(k !== "open" ? { f: k } : {}), ...(sp.type ? { type: sp.type } : {}) })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="طلبات الموظفين" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "طلبات الموارد البشرية" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="طلبات جديدة" value={pending} tone={pending ? "text-amber-300" : "text-white"} icon={Inbox} />
        <Kpi label="قيد التنفيذ" value={progress} tone="text-sky-300" icon={Clock} />
        <Kpi label="اكتملت هذا الشهر" value={doneMonth} tone="text-emerald-300" icon={CheckCircle2} />
        <Kpi label="الخطابات تُصدر تلقائياً" value="3 أنواع" tone="text-gold-300" icon={FileBadge} hint="تعريف بالراتب · بدون راتب · شهادة خبرة" />
      </div>
      {manage && <Collapsible label="طلب جديد نيابةً عن موظف"><HrRequestForm employees={employees} /></Collapsible>}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={href(k)} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
        ))}
        <form className="mr-auto"><input type="hidden" name="f" value={f} />
          <select name="type" defaultValue={sp.type ?? ""} className="input w-auto !py-1.5" aria-label="نوع الطلب">
            <option value="">كل الأنواع</option>
            {Object.entries(HR_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn-secondary !py-1.5 mr-2">تصفية</button>
        </form>
      </div>
      <div className="card">
        {reqs.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد طلبات</p>
          : <ul className="divide-y divide-neutral-100">{reqs.map((r) => <HrRequestRow key={r.id} r={r} manage={manage} />)}</ul>}
      </div>
    </div>
  );
}
