import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma, ViolationCategory } from "@prisma/client";
import { CheckCircle2, Clock, Fingerprint, Gavel, Wallet } from "lucide-react";
import { ReportViolationForm, ViolationRow, ViolationTypeForm } from "@/components/hr/DisciplineParts";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABELS, canDecideViolations, canReportAny, decisionQueueWhere, penaltyRemaining } from "@/lib/discipline";
import { formatSAR } from "@/lib/format";
import { attendanceSuggestions, suggestionText } from "@/lib/attendance-violations";
import { currentMonthKey, dateKey, monthBounds, riyadhToday } from "@/lib/time";

export const metadata = { title: "المخالفات والجزاءات" };
type SP = { tab?: string; q?: string; sug?: string };
const INCLUDE = { employee: { select: { id: true, fullName: true } }, type: { select: { name: true, category: true } } } as const;

export default async function DisciplinePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const hr = can(user, "employees", "EDIT");
  const decider = canDecideViolations(user);
  const team = user.employeeId ? await db.employee.findMany({ where: { managerId: user.employeeId, status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, hireDate: true } }) : [];
  if (!hr && team.length === 0) redirect("/me");

  const sp = await searchParams;
  const today = riyadhToday();
  const tabs = ["queue", "reply", "decided", "all", ...(hr ? ["rules"] : [])];
  const tab = tabs.includes(sp.tab ?? "") ? sp.tab! : decider ? "queue" : "all";
  const q = sp.q?.trim();
  const ar = await arLookup(q, ["Employee"]);
  const scope: Prisma.ViolationWhereInput = hr ? {} : { employee: { managerId: user.employeeId } };
  const search: Prisma.ViolationWhereInput = q ? { OR: [{ employee: { fullName: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Employee", "employeeId"), ...(Number(q.replace(/\D/g, "")) ? [{ number: Number(q.replace(/\D/g, "")) }] : [])] } : {};
  const byTab: Record<string, Prisma.ViolationWhereInput> = {
    queue: decisionQueueWhere(today), reply: { status: "PENDING_REPLY", replyDeadline: { gte: today } }, decided: { status: { in: ["DECIDED", "DISMISSED"] } }, all: {}, rules: {},
  };
  const { start, end } = monthBounds(currentMonthKey());
  const [rows, types, employees, queue, pendingReply, decidedMonth, owed] = await Promise.all([
    tab === "rules" ? [] : db.violation.findMany({ where: { AND: [scope, byTab[tab], search] }, include: INCLUDE, orderBy: { createdAt: "desc" }, take: 300 }),
    db.violationType.findMany({ orderBy: [{ category: "asc" }, { order: "asc" }] }),
    hr ? db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, hireDate: true } }) : team,
    db.violation.count({ where: { AND: [scope, decisionQueueWhere(today)] } }),
    db.violation.count({ where: { AND: [scope, { status: "PENDING_REPLY", replyDeadline: { gte: today } }] } }),
    db.violation.count({ where: { AND: [scope, { status: "DECIDED", decidedAt: { gte: start, lt: end } }] } }),
    hr ? db.violation.findMany({ where: { status: "DECIDED", deductionAmount: { gt: 0 } }, include: { deductions: true } }) : [],
  ]);
  const owedTotal = owed.reduce((s, v) => s + penaltyRemaining(v), 0);
  // مقترحات من سجل الحضور (تأخر متكرر أو غياب) — تُعبّئ نموذج التسجيل فقط
  const canReport = canReportAny(user) || team.length > 0;
  const suggestions = canReport ? await attendanceSuggestions(employees, today) : [];
  const picked = sp.sug ? suggestions.find((x) => `${x.employeeId}:${x.kind}` === sp.sug) : undefined;
  const prefill = picked && { employeeId: picked.employeeId, typeId: picked.typeId, occurredAt: dateKey(picked.days[picked.days.length - 1].date), description: suggestionText(picked) };
  const chip = (k: string, l: string) => (
    <Link key={k} href={`/employees/discipline?tab=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${tab === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="المخالفات والجزاءات" crumbs={[{ label: "الموظفين", href: hr ? "/employees/profiles" : undefined }, { label: "المخالفات والجزاءات" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="بانتظار القرار" value={queue} tone={queue ? "text-amber-300" : "text-white"} icon={Gavel} hint="ردّ الموظف أو انتهت المهلة" />
        <Kpi label="بانتظار رد الموظف" value={pendingReply} tone="text-sky-300" icon={Clock} />
        <Kpi label="جزاءات هذا الشهر" value={decidedMonth} tone="text-rose-300" icon={CheckCircle2} />
        {hr && <Kpi label="حسم لم يُخصم بعد" value={formatSAR(owedTotal)} tone="text-gold-300" icon={Wallet} hint="يُخصم تلقائياً من المسيرات القادمة" />}
      </div>

      {canReport && suggestions.length > 0 && (
        <section className="card space-y-3 p-5" aria-labelledby="att-sug-h">
          <h2 id="att-sug-h" className="flex items-center gap-2 font-semibold"><Fingerprint size={17} aria-hidden="true" /> مقترحات من سجل الحضور هذا الشهر</h2>
          <p className="text-xs text-neutral-500">تأخر 3 مرات فأكثر، أو غياب دون إذن أو إجازة معتمدة. الاقتراح لا يسجّل مخالفة: راجع السجل وتحقق من العذر قبل التسجيل.</p>
          <ul className="divide-y divide-neutral-100">
            {suggestions.map((x) => (
              <li key={`${x.employeeId}:${x.kind}`} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="font-medium">{x.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${x.kind === "late" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>
                  {x.kind === "late" ? `تأخر ${x.days.length} ${x.days.length <= 10 ? "مرات" : "مرة"}` : `غياب ${x.days.length === 1 ? "يوم واحد" : x.days.length === 2 ? "يومان" : `${x.days.length} أيام`}`}
                </span>
                {x.reported
                  ? <span className="text-xs text-neutral-500">سُجّلت مخالفة من هذا النوع هذا الشهر</span>
                  : <Link href={`/employees/discipline?sug=${x.employeeId}:${x.kind}#report`} className="link ms-auto text-xs">تسجيل مخالفة بهذه البيانات</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {canReport && (
        <div id="report"><Collapsible key={sp.sug ?? "new"} label="تسجيل مخالفة" defaultOpen={!!prefill}><ReportViolationForm employees={employees} types={types.filter((t) => t.active)} prefill={prefill} /></Collapsible></div>
      )}

      <div className="flex flex-wrap gap-2">
        {chip("queue", `بانتظار القرار${queue ? ` (${queue})` : ""}`)}
        {chip("reply", "بانتظار رد الموظف")}
        {chip("decided", "صدر فيها قرار")}
        {chip("all", "الكل")}
        {hr && chip("rules", "لائحة الجزاءات")}
      </div>

      {tab === "rules" ? (
        <div className="space-y-4">
          <p className="rounded-xl border border-gold-500/40 bg-white/5 p-3 text-sm text-navy-100">
            اللائحة المبدئية مبنية على النموذج الاسترشادي لوزارة الموارد البشرية — <b className="text-gold-300">راجعها على لائحة تنظيم العمل المعتمدة لمنشأتكم</b> وعدّل ما يلزم.
            النسب من الأجر اليومي، والمرة الثانية والثالثة والرابعة تُحسب خلال 180 يوماً من المخالفة السابقة. الحسم للمخالفة الواحدة لا يتجاوز أجر 5 أيام، ولا يُخصم في الشهر أكثر من أجر 5 أيام (يُرحَّل الباقي).
          </p>
          {(Object.keys(CATEGORY_LABELS) as ViolationCategory[]).map((c) => (
            <section key={c} className="card p-5 space-y-4">
              <h2 className="font-semibold">{CATEGORY_LABELS[c]}</h2>
              <div className="space-y-4 divide-y divide-neutral-100">
                {types.filter((t) => t.category === c).map((t) => (
                  <div key={t.id} className={`pt-4 first:pt-0 ${t.active ? "" : "opacity-60"}`}>
                    {decider ? <ViolationTypeForm t={t} /> : <p className="text-sm">{t.name}</p>}
                  </div>
                ))}
              </div>
            </section>
          ))}
          {decider && <Collapsible label="إضافة مخالفة للائحة"><ViolationTypeForm nextOrder={types.length} /></Collapsible>}
        </div>
      ) : (
        <>
          <SearchBox placeholder="اسم الموظف أو رقم المخالفة" defaultValue={q}><input type="hidden" name="tab" value={tab} /></SearchBox>
          <div className="card p-0">
            {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد مخالفات</p> : (
              <ul className="divide-y divide-neutral-100">{rows.map((v) => <ViolationRow key={v.id} v={v} />)}</ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
