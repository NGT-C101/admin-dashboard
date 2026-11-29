import { Mail, MessageCircle, Phone } from "lucide-react";
import EmployeeAvatar, { photoUrl } from "@/components/EmployeeAvatar";
import OccasionsStrip from "@/components/OccasionsStrip";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireUser } from "@/lib/auth";
import { attendanceData } from "@/lib/attendance";
import { whatsappLink } from "@/lib/clients";
import { arIn, arLookup } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { getOccasions } from "@/lib/occasions";

export const metadata = { title: "دليل الموظفين" };

const TODAY: Record<string, [string, string]> = {
  present: ["حاضر", "bg-emerald-50 text-emerald-700"], mission: ["في مأمورية", "bg-amber-50 text-amber-800"],
  leave: ["في إجازة", "bg-sky-50 text-sky-700"], absent: ["غير موجود", "bg-neutral-100 text-neutral-500"],
  "not-yet": ["لم يصل بعد", "bg-neutral-100 text-neutral-500"], weekend: ["عطلة", "bg-neutral-100 text-neutral-500"], holiday: ["عطلة", "bg-neutral-100 text-neutral-500"],
};

// دليل الموظفين لكل مستخدمي المنصة: بيانات التواصل والحالة اليوم فقط، دون بيانات حساسة
export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ q?: string; dept?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = sp.q?.trim();
  const ar = await arLookup(q, ["Employee"]);
  const [emps, depts, occasions] = await Promise.all([
    db.employee.findMany({
      where: {
        status: { not: "TERMINATED" },
        ...(sp.dept ? { orgDepartment: sp.dept } : {}),
        ...(q ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { jobTitle: { contains: q, mode: "insensitive" } }, { orgDepartment: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, ...arIn(ar, "Employee")] } : {}),
      },
      orderBy: [{ orgDepartment: "asc" }, { fullName: "asc" }],
      select: { id: true, number: true, fullName: true, jobTitle: true, orgDepartment: true, phone: true, hireDate: true, photoKey: true, photoUpdatedAt: true, user: { select: { email: true } } },
    }),
    db.employee.findMany({ where: { status: { not: "TERMINATED" }, orgDepartment: { not: null } }, select: { orgDepartment: true }, distinct: ["orgDepartment"] }),
    getOccasions(),
  ]);
  const data = await attendanceData(emps.map((e) => e.id), new Date(0), new Date(0));
  const states = new Map(emps.map((e) => [e.id, data.state(e, data.today)]));
  const groups = Object.entries(Object.groupBy(emps, (e) => e.orgDepartment ?? "بدون إدارة محددة"));
  const hr = can(user, "employees");

  return (
    <div className="space-y-6">
      <PageHeader title="دليل الموظفين" crumbs={[{ label: "دليل الموظفين" }]} />
      <OccasionsStrip items={occasions} linkTo={hr ? "profile" : "none"} />
      <SearchBox placeholder="الاسم، المسمى، الإدارة، الجوال" defaultValue={sp.q}>
        <select name="dept" defaultValue={sp.dept ?? ""} className="input w-auto" aria-label="الإدارة">
          <option value="">جميع الإدارات</option>
          {depts.map((d) => <option key={d.orgDepartment} value={d.orgDepartment!}>{d.orgDepartment}</option>)}
        </select>
      </SearchBox>
      {emps.length === 0 && <p className="card p-8 text-center text-neutral-500">لا توجد نتائج</p>}
      {groups.map(([dept, list]) => (
        <section key={dept} className="space-y-3">
          <h2 className="text-lg font-semibold text-gold-300">{dept} <span className="text-sm text-navy-200">({list!.length})</span></h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list!.map((e) => {
              const st = states.get(e.id)!;
              const key = st.kind === "present" && st.mission ? "mission" : st.kind;
              const [label, cls] = TODAY[key] ?? ["—", "bg-neutral-100 text-neutral-500"];
              const wa = whatsappLink(e.phone);
              return (
                <li key={e.id} className="card flex items-center gap-3 p-4">
                  <EmployeeAvatar name={e.fullName} photo={photoUrl(e)} size="lg" square />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <a href={hr ? `/employees/profiles/${e.id}` : undefined} className={`truncate font-semibold text-navy-900 ${hr ? "hover:underline" : ""}`}>{e.fullName}</a>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${cls}`}>{label}</span>
                    </div>
                    <div className="truncate text-sm text-neutral-600">{e.jobTitle}</div>
                    <div dir="ltr" className="text-right text-xs font-semibold text-neutral-400">EMP-{String(e.number).padStart(4, "0")}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {e.phone && <a href={`tel:${e.phone}`} className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-xs hover:bg-neutral-200" aria-label={`اتصال بـ ${e.fullName}`}><Phone size={12} /><span dir="ltr">{e.phone}</span></a>}
                      {wa && <a href={wa} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-100"><MessageCircle size={12} /> واتساب</a>}
                      {e.user?.email && <a href={`mailto:${e.user.email}`} className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-xs hover:bg-neutral-200"><Mail size={12} /> بريد</a>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
