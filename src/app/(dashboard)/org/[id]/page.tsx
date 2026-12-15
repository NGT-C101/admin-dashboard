import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Network, Settings2, UserRound, Users } from "lucide-react";
import GoldSkyline from "@/components/sections/GoldSkyline";
import { orgIcon } from "@/components/sections/OrgIcon";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { initials } from "@/lib/hr";
import { canManageOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

type Person = { id: string; fullName: string; jobTitle: string };

// صفحة القسم الإداري: إداراته، ومدير كل إدارة، وموظفوها (الاسم والمسمى فقط — مثل دليل الموظفين)
export default async function OrgSectionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const section = await db.orgSection.findUnique({
    where: { id },
    select: {
      id: true, name: true, description: true, icon: true,
      manager: { select: { id: true, fullName: true, jobTitle: true } },
      units: {
        orderBy: [{ order: "asc" }, { name: "asc" }],
        select: { id: true, name: true, manager: { select: { id: true, fullName: true, jobTitle: true } } },
      },
    },
  });
  if (!section) notFound();

  const staff = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, orgDepartment: section.name },
    select: { id: true, fullName: true, jobTitle: true, orgUnitId: true },
    orderBy: { fullName: "asc" },
  });
  const byUnit = new Map<string, Person[]>();
  const loose: Person[] = [];
  const unitIds = new Set(section.units.map((u) => u.id));
  for (const e of staff) {
    if (e.orgUnitId && unitIds.has(e.orgUnitId)) byUnit.set(e.orgUnitId, [...(byUnit.get(e.orgUnitId) ?? []), e]);
    else loose.push(e);
  }
  const profiles = can(user, "employees");
  const Icon = orgIcon(section.icon);

  const PersonRow = ({ p }: { p: Person }) => {
    const body = (
      <>
        <span className="ngs-person-av" aria-hidden="true">{initials(p.fullName)}</span>
        <span className="min-w-0"><span className="block truncate font-semibold">{p.fullName}</span><small className="truncate">{p.jobTitle}</small></span>
      </>
    );
    return profiles ? <Link href={`/employees/profiles/${p.id}`} className="ngs-person">{body}</Link> : <div className="ngs-person">{body}</div>;
  };

  return (
    <div className="ngs space-y-7">
      <header className="ngs-head keep-dark">
        <div className="relative z-10">
          <Link href="/org" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gold-200 hover:text-white">
            <ArrowRight size={16} aria-hidden="true" /> الأقسام الإدارية
          </Link>
          <h1 className="ngs-title flex items-center gap-3">
            <Icon aria-hidden="true" size={40} strokeWidth={1.5} className="text-gold-300" />
            {section.name}
          </h1>
          <span className="ngs-rule" aria-hidden="true" />
          {section.description && <p className="ngs-sub">{section.description}</p>}
          {canManageOrg(user) && (
            <Link href={`/org/manage#s-${section.id}`} className="ngs-head-btn"><Settings2 size={17} aria-hidden="true" /> تعديل القسم وإداراته</Link>
          )}
        </div>
        <GoldSkyline className="ngs-sky" />
      </header>

      <div className="ngs-kpis">
        <div className="ngs-kpi"><span className="ngs-kpi-ic"><Network size={22} aria-hidden="true" /></span><div><b>{section.units.length}</b><span>{section.units.length === 1 ? "إدارة" : "إدارات"}</span></div></div>
        <div className="ngs-kpi"><span className="ngs-kpi-ic"><Users size={22} aria-hidden="true" /></span><div><b>{staff.length}</b><span>{staff.length === 1 ? "موظف" : "موظفين"}</span></div></div>
        <div className="ngs-kpi"><span className="ngs-kpi-ic"><UserRound size={22} aria-hidden="true" /></span><div><b className="!text-base">{section.manager?.fullName ?? "لم يُحدَّد"}</b><span>مدير القسم</span></div></div>
      </div>

      {section.units.length === 0 && loose.length === 0 ? (
        <p className="ng-empty">لا توجد إدارات أو موظفون في هذا القسم بعد.</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {section.units.map((u) => {
            const people = byUnit.get(u.id) ?? [];
            return (
              <section key={u.id} className="ngs-unit" aria-labelledby={`u-${u.id}`}>
                <h2 id={`u-${u.id}`}><span className="ngs-unit-ic"><Network size={20} aria-hidden="true" /></span>{u.name}</h2>
                <div className="ngs-unit-meta">
                  <span>المدير: <strong>{u.manager?.fullName ?? "لم يُحدَّد"}</strong></span>
                  <span>{people.length} {people.length === 1 ? "موظف" : "موظفين"}</span>
                </div>
                <div className="ngs-people">
                  {people.length ? people.map((p) => <PersonRow key={p.id} p={p} />) : <p className="ngs-none">لا يوجد موظفون في هذه الإدارة بعد.</p>}
                </div>
              </section>
            );
          })}
          {loose.length > 0 && (
            <section className="ngs-unit" aria-labelledby="u-loose">
              <h2 id="u-loose"><span className="ngs-unit-ic"><Users size={20} aria-hidden="true" /></span>موظفو القسم بدون إدارة محددة</h2>
              <div className="ngs-unit-meta"><span>حدّد إدارة كل موظف من ملفه في «البيانات الوظيفية».</span></div>
              <div className="ngs-people">{loose.map((p) => <PersonRow key={p.id} p={p} />)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
