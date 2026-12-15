import Link from "next/link";
import { ChevronLeft, Network, Settings2, Users } from "lucide-react";
import GoldSkyline from "@/components/sections/GoldSkyline";
import SectionArt from "@/components/sections/SectionArt";
import { orgIcon } from "@/components/sections/OrgIcon";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageOrg, isOrgArt } from "@/lib/org";

export const dynamic = "force-dynamic";

// «الأقسام الإدارية»: أقسام الشركة وإداراتها بنفس طابع «أقسام المنصة» — مفتوحة لكل المستخدمين مثل دليل الموظفين
export default async function OrgPage() {
  const user = await requireUser();
  const [sections, counts] = await Promise.all([
    db.orgSection.findMany({
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: { id: true, name: true, description: true, icon: true, art: true, units: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { name: true } } },
    }),
    db.employee.groupBy({ by: ["orgDepartment"], where: { status: { not: "TERMINATED" }, orgDepartment: { not: null } }, _count: true }),
  ]);
  const staff = new Map(counts.map((c) => [c.orgDepartment, c._count]));
  const manage = canManageOrg(user);

  return (
    <div className="ngs space-y-7">
      <header className="ngs-head keep-dark">
        <div className="relative z-10">
          <h1 className="ngs-title">الأقسام الإدارية</h1>
          <span className="ngs-rule" aria-hidden="true" />
          {manage && (
            <Link href="/org/manage" className="ngs-head-btn"><Settings2 size={17} aria-hidden="true" /> إدارة الأقسام والإدارات</Link>
          )}
        </div>
        <GoldSkyline className="ngs-sky" />
      </header>

      {sections.length === 0 ? (
        <p className="ng-empty">لم تُضف أقسام إدارية بعد.{manage && <> <Link href="/org/manage" className="underline">أضف أول قسم</Link></>}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {sections.map((s) => {
            const Icon = orgIcon(s.icon);
            const n = staff.get(s.name) ?? 0;
            const shown = s.units.slice(0, 4);
            return (
              <article key={s.id} className="ngs-card">
                <Link href={`/org/${s.id}`} className="ngs-link" aria-label={`فتح قسم ${s.name}`} />
                <div className="ngs-card-top">
                  <h2 className="ngs-card-title">
                    <Icon aria-hidden="true" className="ngs-card-ic" strokeWidth={1.6} />
                    {s.name}
                  </h2>
                  {s.description && <p className="ngs-card-desc">{s.description}</p>}
                  {shown.length > 0 && (
                    <ul className="ngs-chips" aria-label={`إدارات ${s.name}`}>
                      {shown.map((u) => <li key={u.name}>{u.name}</li>)}
                      {s.units.length > shown.length && <li className="is-more">+{s.units.length - shown.length}</li>}
                    </ul>
                  )}
                </div>
                <div className="ngs-art-wrap">
                  <SectionArt kind={isOrgArt(s.art) ? s.art : "admin-affairs"} />
                </div>
                <Link href={`/org/${s.id}`} className="ngs-stat">
                  <span className="ngs-stat-main">
                    <span className="ngs-stat-label">
                      <Network aria-hidden="true" size={20} strokeWidth={1.6} className="ngs-stat-ic" />
                      الإدارات
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="ngs-stat-value">{s.units.length} <small>{s.units.length === 1 ? "إدارة" : "إدارات"}</small></span>
                      <span className="ngs-pill"><Users size={14} aria-hidden="true" /> {n} {n === 1 ? "موظف" : "موظفين"}</span>
                    </span>
                  </span>
                  <span className="ngs-chev" aria-hidden="true"><ChevronLeft size={18} /></span>
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
