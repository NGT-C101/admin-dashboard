import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { AlarmClock, Clock, GraduationCap, Wallet } from "lucide-react";
import { CertRow, CertificateForm, CourseForm, CourseRow } from "@/components/hr/TrainingParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { alertHorizon, canManageTraining, getTrainingSettings } from "@/lib/training";
import { saveTrainingSettingsAction } from "../training-actions";

export const metadata = { title: "التدريب والشهادات" };
type SP = { tab?: string; f?: string; q?: string };

const COURSE_FILTERS: [string, string][] = [["open", "القادمة والجارية"], ["awaiting", "بانتظار رصد النتائج"], ["completed", "المكتملة"], ["all", "الكل"]];
const CERT_FILTERS: [string, string][] = [["soon", "تنتهي قريباً"], ["expired", "المنتهية"], ["all", "كل الشهادات"]];

export default async function TrainingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("employees");
  const hr = canManageTraining(user);
  const sp = await searchParams;
  const tab = ["courses", "certs", ...(hr ? ["settings"] : [])].includes(sp.tab ?? "") ? sp.tab! : "courses";
  const q = sp.q?.trim();
  const today = riyadhToday();
  const settings = await getTrainingSettings();
  const horizon = alertHorizon(settings);
  const soonEnd = new Date(today.getTime() + horizon * DAY_MS);
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const yearEnd = new Date(Date.UTC(today.getUTCFullYear() + 1, 0, 1));

  const ar = await arLookup(q, ["Employee", "TrainingCourse", "EmployeeCertificate"]);
  const num = Number(q?.replace(/\D/g, "") || 0);

  // ===== الدورات =====
  // بدون اختيار: القادمة والجارية، وإن لم توجد فالكل
  const openWhere: Prisma.TrainingCourseWhereInput = { status: "PLANNED", OR: [{ endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }] };
  const cf = COURSE_FILTERS.some(([k]) => k === sp.f) ? sp.f! : tab === "courses" && !(await db.trainingCourse.count({ where: openWhere })) ? "all" : "open";
  const courseWhere = ({
    open: openWhere,
    awaiting: { status: "PLANNED", OR: [{ endDate: { lt: today } }, { endDate: null, startDate: { lt: today } }] },
    completed: { status: "COMPLETED" },
    all: {},
  } satisfies Record<string, Prisma.TrainingCourseWhereInput>)[cf as "all"] as Prisma.TrainingCourseWhereInput;
  const courseSearch: Prisma.TrainingCourseWhereInput = q ? { OR: [
    { title: { contains: q, mode: "insensitive" } }, { provider: { contains: q, mode: "insensitive" } }, ...arIn(ar, "TrainingCourse"),
    { trainees: { some: { OR: [{ employee: { fullName: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Employee", "employeeId")] } } },
    ...(num ? [{ number: num }] : []),
  ] } : {};

  // ===== الشهادات =====
  const ff = CERT_FILTERS.some(([k]) => k === sp.f) ? sp.f! : "soon";
  const certWhere = ({
    soon: { expiresAt: { gte: today, lte: soonEnd } },
    expired: { expiresAt: { lt: today } },
    all: {},
  } satisfies Record<string, Prisma.EmployeeCertificateWhereInput>)[ff as "all"] as Prisma.EmployeeCertificateWhereInput;
  const certSearch: Prisma.EmployeeCertificateWhereInput = q ? { OR: [
    { name: { contains: q, mode: "insensitive" } }, { issuer: { contains: q, mode: "insensitive" } }, ...arIn(ar, "EmployeeCertificate"),
    { employee: { fullName: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Employee", "employeeId"),
    ...(num ? [{ number: num }] : []),
  ] } : {};
  const currentEmp = { employee: { status: { not: "TERMINATED" as const } } };

  const [courses, certs, yearCourses, soonCount, expiredCount, awaitingCount, employees] = await Promise.all([
    tab === "courses" ? db.trainingCourse.findMany({
      where: { AND: [courseWhere, courseSearch] }, orderBy: { startDate: cf === "open" ? "asc" : "desc" }, take: 300,
      include: { trainees: { select: { status: true } } },
    }) : [],
    tab === "certs" ? db.employeeCertificate.findMany({
      where: { AND: [certWhere, certSearch, ff === "all" ? {} : currentEmp] }, orderBy: ff === "all" ? { createdAt: "desc" } : { expiresAt: "asc" }, take: 500,
      include: { employee: { select: { id: true, fullName: true } } },
    }) : [],
    db.trainingCourse.findMany({
      where: { status: { not: "CANCELLED" }, startDate: { gte: yearStart, lt: yearEnd } },
      select: { hours: true, cost: true, status: true, trainees: { select: { status: true } } },
    }),
    db.employeeCertificate.count({ where: { ...currentEmp, expiresAt: { gte: today, lte: soonEnd } } }),
    db.employeeCertificate.count({ where: { ...currentEmp, expiresAt: { lt: today } } }),
    db.trainingCourse.count({ where: { status: "PLANNED", OR: [{ endDate: { lt: today } }, { endDate: null, startDate: { lt: today } }] } }),
    hr ? db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: [{ orgDepartment: "asc" }, { fullName: "asc" }], select: { id: true, fullName: true, orgDepartment: true } }) : [],
  ]);
  // ساعات التدريب المنجزة هذا العام = ساعات الدورة × عدد من أتمّها
  const traineeHours = yearCourses.filter((c) => c.status === "COMPLETED").reduce((s, c) => s + Number(c.hours ?? 0) * c.trainees.filter((t) => t.status === "COMPLETED").length, 0);
  const spend = yearCourses.reduce((s, c) => s + Number(c.cost ?? 0), 0);

  const chip = (t: string, k: string, l: string, active: boolean) => (
    <Link key={k} href={`/employees/training?tab=${t}&f=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${active ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );
  const tabLink = (k: string, l: string) => (
    <Link key={k} href={`/employees/training?tab=${k}`} className={`px-4 py-2 text-sm rounded-xl ${tab === k ? "bg-white text-navy-900 font-semibold" : "text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="التدريب والشهادات" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "التدريب والشهادات" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`دورات ${today.getUTCFullYear()}`} value={yearCourses.length} tone="text-sky-300" icon={GraduationCap} hint={awaitingCount ? `${awaitingCount} بانتظار رصد النتائج` : undefined} />
        <Kpi label="ساعات تدريب منجزة هذا العام" value={Math.round(traineeHours * 10) / 10} tone="text-emerald-300" icon={Clock} hint="ساعات الدورة × من أتمّها" />
        <Kpi label="تكلفة التدريب هذا العام (ريال)" value={Math.round(spend).toLocaleString("en-US")} tone="text-gold-300" icon={Wallet} />
        <Kpi label={`شهادات تنتهي خلال ${horizon} يوماً`} value={soonCount} tone={soonCount ? "text-amber-300" : "text-white"} icon={AlarmClock} hint={expiredCount ? `${expiredCount} شهادة منتهية` : "لا توجد شهادات منتهية"} />
      </div>

      <div className="flex flex-wrap gap-1 rounded-2xl bg-white/5 p-1 w-fit">
        {tabLink("courses", "الدورات التدريبية")}
        {tabLink("certs", "سجل الشهادات")}
        {hr && tabLink("settings", "إعدادات التذكير")}
      </div>

      {tab === "courses" && (
        <>
          {hr && <Collapsible label="إضافة دورة تدريبية"><CourseForm employees={employees} /></Collapsible>}
          <div className="flex flex-wrap gap-2">{COURSE_FILTERS.map(([k, l]) => chip("courses", k, k === "awaiting" && awaitingCount ? `${l} (${awaitingCount})` : l, cf === k))}</div>
          <SearchBox placeholder="اسم الدورة أو الجهة أو اسم متدرب أو رقم الدورة" defaultValue={q}>
            <input type="hidden" name="tab" value="courses" /><input type="hidden" name="f" value={cf} />
          </SearchBox>
          <div className="card p-0">
            {courses.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد دورات</p> : (
              <ul className="divide-y divide-neutral-100">{courses.map((c) => <CourseRow key={c.id} c={c} />)}</ul>
            )}
          </div>
        </>
      )}

      {tab === "certs" && (
        <>
          {hr && <Collapsible label="تسجيل شهادة لموظف"><CertificateForm employees={employees} /></Collapsible>}
          <div className="flex flex-wrap gap-2">
            {CERT_FILTERS.map(([k, l]) => chip("certs", k, k === "soon" && soonCount ? `${l} (${soonCount})` : k === "expired" && expiredCount ? `${l} (${expiredCount})` : l, ff === k))}
          </div>
          <SearchBox placeholder="اسم الشهادة أو الجهة أو اسم الموظف" defaultValue={q}>
            <input type="hidden" name="tab" value="certs" /><input type="hidden" name="f" value={ff} />
          </SearchBox>
          <div className="card p-0">
            {certs.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد شهادات</p> : (
              <ul className="divide-y divide-neutral-100">{certs.map((c) => <CertRow key={c.id} c={c} horizon={horizon} />)}</ul>
            )}
          </div>
        </>
      )}

      {tab === "settings" && hr && (
        <div className="card p-5 space-y-3 max-w-2xl">
          <h2 className="font-semibold">التذكير بانتهاء الشهادات</h2>
          <p className="text-sm text-neutral-600">يصل إشعار في الجرس للموظف وللموارد البشرية قبل انتهاء الشهادة بالمدد التالية، ثم عند انتهائها.</p>
          <ActionForm action={saveTrainingSettingsAction} submitLabel="حفظ" resetOnSuccess={false}>
            <label className="block space-y-1">
              <span className="text-sm text-neutral-600">قبل الانتهاء بـ (أيام، افصل بينها بفاصلة)</span>
              <input name="remindDays" defaultValue={settings.remindDays.join("، ")} className="input max-w-xs" />
            </label>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
