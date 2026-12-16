import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Network, Settings2, ShieldCheck, UserRound, Users } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { PERMISSION_SECTIONS } from "@/lib/permissions";
import { readSectionPerms } from "@/lib/section-perms";
import { saveHandoffDays, saveSectionPerms } from "../manage/actions";
import { managesHandoff, orgScope } from "@/lib/handoffs";
import GoldSkyline from "@/components/sections/GoldSkyline";
import { orgIcon } from "@/components/sections/OrgIcon";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { initials } from "@/lib/hr";
import { riyadhToday } from "@/lib/time";
import { unitProfits } from "@/lib/unit-profit";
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
      id: true, name: true, description: true, icon: true, defaultPerms: true, handoffDays: true,
      manager: { select: { id: true, fullName: true, jobTitle: true } },
      units: {
        orderBy: [{ order: "asc" }, { name: "asc" }],
        select: { id: true, name: true, manager: { select: { id: true, fullName: true, jobTitle: true } }, services: { where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } } },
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
  const perms = readSectionPerms(section.defaultPerms);
  const Icon = orgIcon(section.icon);
  // وارد القسم من الإسناد بين الإدارات: لأعضائه ومديريه ولمن يدير المعاملات
  const hScope = await orgScope(user.employeeId);
  const inSection = user.isAdmin || hScope.sectionIds.has(section.id) || managesHandoff(user, hScope, { sectionId: section.id, unitId: null, assigneeId: null, createdById: "" })
    || section.units.some((u) => hScope.managedUnits.has(u.id)) || can(user, "requests", "MANAGE");
  const today = riyadhToday();
  const hStats = inSection ? await Promise.all([
    db.txHandoff.count({ where: { sectionId: section.id, status: "OPEN" } }),
    db.txHandoff.count({ where: { sectionId: section.id, status: "OPEN", assigneeId: null } }),
    db.txHandoff.count({ where: { sectionId: section.id, status: "OPEN", dueDate: { lt: today } } }),
  ]) : null;
  // ربحية القسم منذ بداية السنة — لقسم الحسابات فقط
  const finance = can(user, "accounts") && section.units.length
    ? await (async () => {
        const t = riyadhToday();
        const rows = (await unitProfits(new Date(Date.UTC(t.getUTCFullYear(), 0, 1)), new Date(t.getTime() + 86400000))).filter((r) => r.sectionId === section.id);
        const sum = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, costs: a.costs + r.costs, profit: a.profit + r.profit }), { revenue: 0, costs: 0, profit: 0 });
        return { ...sum, year: t.getUTCFullYear() };
      })()
    : null;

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
                {u.services.length > 0 && (
                  <p className="ngs-unit-meta !mt-3"><span>تُوجَّه إليها معاملات: <strong>{u.services.map((x) => x.name).join("، ")}</strong></span></p>
                )}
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
      {hStats && (
        <section className="card space-y-3 p-5" aria-labelledby="sec-ho-h">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="sec-ho-h" className="font-semibold">وارد القسم من الإدارات الأخرى</h2>
            <Link href={`/handoffs?section=${section.id}`} className="ms-auto text-sm link">فتح الوارد</Link>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-neutral-50 p-3">مفتوح: <b>{hStats[0]}</b></div>
            <div className="rounded-lg bg-neutral-50 p-3">لم يُستلم بعد: <b className={hStats[1] ? "text-amber-700" : ""}>{hStats[1]}</b></div>
            <div className="rounded-lg bg-neutral-50 p-3">متأخر: <b className={hStats[2] ? "text-rose-700" : ""}>{hStats[2]}</b></div>
          </div>
          {canManageOrg(user) ? (
            <ActionForm action={saveHandoffDays} submitLabel="حفظ المهلة" resetOnSuccess={false} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={section.id} />
              <label className="text-sm">مهلة الرد على الطلبات الداخلية (أيام عمل)
                <input name="handoffDays" type="number" min={1} max={30} defaultValue={section.handoffDays ?? ""} placeholder="بلا مهلة" className="input mt-1 w-40" />
              </label>
            </ActionForm>
          ) : section.handoffDays ? <div className="text-xs text-neutral-500">مهلة الرد: {section.handoffDays} أيام عمل</div> : null}
        </section>
      )}
      {finance && (
        <section className="card space-y-3 p-5" aria-labelledby="sec-fin-h">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="sec-fin-h" className="font-semibold">ربحية القسم منذ بداية {finance.year}</h2>
            <Link href={`/accounts/unit-profitability?year=${finance.year}`} className="ms-auto text-sm link">التفاصيل حسب الإدارة</Link>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-neutral-50 p-3">إيراد خدمات القسم: <b>{formatSAR(finance.revenue)}</b></div>
            <div className="rounded-lg bg-neutral-50 p-3">الرواتب والتكاليف: <b>{formatSAR(finance.costs)}</b></div>
            <div className="rounded-lg bg-neutral-50 p-3">صافي المساهمة: <b className={finance.profit < 0 ? "text-rose-700" : "text-emerald-700"}>{formatSAR(finance.profit)}</b>{finance.revenue > 0 && <span className="text-neutral-500"> ({Math.round((finance.profit / finance.revenue) * 100)}%)</span>}</div>
          </div>
        </section>
      )}
      {user.isAdmin && (
        <section className="card space-y-3 p-5" aria-labelledby="sec-perms-h">
          <h2 id="sec-perms-h" className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} aria-hidden="true" /> صلاحيات أعضاء القسم الافتراضية</h2>
          <p className="text-sm text-neutral-600">تُمنح تلقائياً لحساب الموظف عند تعيينه في إحدى إدارات هذا القسم. ترفع الصلاحية ولا تخفّضها، ولا تمس حسابات مديري النظام.</p>
          <ActionForm action={saveSectionPerms} submitLabel="حفظ صلاحيات القسم" resetOnSuccess={false}>
            <input type="hidden" name="id" value={section.id} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PERMISSION_SECTIONS.map((d) => (
                <label key={d.department} className="block text-sm">
                  <span className="mb-1 block text-neutral-600">{d.title}</span>
                  <select name={`perm_${d.department}`} defaultValue={perms[d.department] ?? ""} className="input">
                    <option value="">بدون</option><option value="VIEW">عرض</option><option value="EDIT">تعديل</option><option value="MANAGE">إدارة كاملة</option>
                  </select>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="applyNow" className="size-4 accent-brand-600" /> تطبيقها الآن على موظفي القسم الحاليين</label>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
