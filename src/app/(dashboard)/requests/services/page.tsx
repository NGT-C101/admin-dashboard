import Link from "next/link";
import { BarChart3 } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysAr } from "@/lib/tx-workflow";
import { saveServiceWorkflow } from "../workflow-actions";
import PathEditor from "@/components/tx/PathEditor";
import { servicePath } from "@/lib/tx-path";
import TemplatesEditor from "@/components/handoffs/TemplatesEditor";
import { readTemplates } from "@/lib/handoff-labels";

const DEPARTMENTS = ["التأسيس والاستثمار", "الخدمات الحكومية", "الموارد البشرية", "التراخيص الصناعية", "الخدمات المالية"];

export const metadata = { title: "مسارات الخدمات ومددها" };

export default async function ServicesWorkflowPage() {
  const user = await requireSection("requests");
  const manage = can(user, "requests", "MANAGE");
  const orgSections = await db.orgSection.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, units: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } } } });
  const units = await db.orgUnit.findMany({ orderBy: [{ section: { order: "asc" } }, { order: "asc" }], select: { id: true, name: true, section: { select: { name: true } } } });
  const [services, entities, stats] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true, govEntityId: true, slaDays: true, steps: true, stepDetails: true, sequentialSteps: true, department: true, orgUnitId: true, handoffTemplates: true } }),
    db.govEntity.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    // متوسط مدة الإنجاز الفعلية لكل خدمة (آخر 180 يوماً) للمساعدة في ضبط المدة المعيارية
    db.$queryRaw<{ id: string; avg: number; n: bigint }[]>`
      SELECT t."serviceTypeId" AS id, AVG(EXTRACT(EPOCH FROM (t."stageChangedAt" - t."createdAt")) / 86400 - t."pausedDays")::float AS avg, COUNT(*) AS n
      FROM "Transaction" t JOIN "Stage" s ON s.id = t."stageId"
      WHERE s.kind = 'DONE' AND t."serviceTypeId" IS NOT NULL AND t."createdAt" > now() - interval '180 days'
      GROUP BY t."serviceTypeId"`,
  ]);
  const avg = new Map(stats.map((s) => [s.id, { days: Math.max(0, Math.round(s.avg)), n: Number(s.n) }]));
  const groups = [
    ...entities.map((e) => ({ id: e.id, name: e.name, items: services.filter((s) => s.govEntityId === e.id) })),
    { id: "general", name: "خدمات عامة", items: services.filter((s) => !s.govEntityId) },
  ].filter((g) => g.items.length);
  const set = services.filter((s) => s.slaDays).length;

  return (
    <div className="space-y-6">
      <PageHeader title="مسارات الخدمات ومددها" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مسارات الخدمات ومددها" }]}
        actions={<Link href="/requests/services/insights" prefetch={false} className="btn-secondary"><BarChart3 size={16} /> لوحة الخدمات والمدد المقترحة</Link>} />
      <p className="text-sm text-navy-100">
        القسم يجمع الخدمات في مؤشرات «برج المراقبة». المدة المعيارية تحدّد الموعد المستهدف تلقائياً عند فتح معاملة للخدمة دون موعد، ومسار التنفيذ (خطوات بوصف ومدة لكل خطوة) يُنسخ إلى المعاملة عند فتحها، ويتابع الموظف إنجازه خطوة بخطوة.
        ({set} من {services.length} خدمة لها مدة معيارية)
      </p>
      <datalist id="dept-list">{[...new Set([...DEPARTMENTS, ...services.map((x) => x.department).filter((x): x is string => !!x)])].map((d) => <option key={d} value={d} />)}</datalist>
      {groups.map((g) => (
        <details key={g.id} className="card" open={groups.length <= 2}>
          <summary className="cursor-pointer select-none p-4 font-semibold">{g.name} <span className="text-xs font-normal text-neutral-500">({g.items.length} خدمة)</span></summary>
          <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
            {g.items.map((s) => {
              const a = avg.get(s.id);
              return (
                <li key={s.id} className="p-4">
                  <form action={saveServiceWorkflow} className="space-y-3">
                    <input type="hidden" name="id" value={s.id} />
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_11rem_13rem] sm:items-start">
                      <div>
                        <p className="font-medium">{s.name}</p>
                        {a && <p className="text-xs text-neutral-500">المتوسط الفعلي: {daysAr(a.days)} ({a.n} معاملة)</p>}
                      </div>
                      <label className="text-xs text-neutral-500">المدة (أيام)
                        <input name="slaDays" type="number" min={1} max={365} defaultValue={s.slaDays ?? ""} disabled={!manage} className="input mt-1" aria-label={`المدة المعيارية لخدمة ${s.name}`} />
                      </label>
                      <label className="text-xs text-neutral-500">القسم
                        <input name="department" list="dept-list" maxLength={60} defaultValue={s.department ?? ""} disabled={!manage} className="input mt-1" aria-label={`القسم لخدمة ${s.name}`} />
                      </label>
                      <label className="text-xs text-neutral-500">الإدارة المنفّذة (للتوزيع)
                        <select name="orgUnitId" defaultValue={s.orgUnitId ?? ""} disabled={!manage} className="input mt-1" aria-label={`الإدارة المنفّذة لخدمة ${s.name}`}>
                          <option value="">كل الموظفين</option>
                          {units.map((u) => <option key={u.id} value={u.id}>{u.section.name} › {u.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <details className="rounded-xl border border-neutral-100 p-3">
                      <summary className="cursor-pointer select-none text-sm font-semibold">
                        مسار التنفيذ <span className="text-xs font-normal text-neutral-500">({s.steps.length ? `${s.steps.length} خطوات${s.sequentialSteps ? "، متسلسل" : ""}` : "غير معرّف"})</span>
                      </summary>
                      <div className="mt-3 space-y-3">
                        <PathEditor initial={servicePath(s)} disabled={!manage} service={s.name} />
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="sequential" defaultChecked={s.sequentialSteps} disabled={!manage} className="mt-1 size-4 accent-brand-600" />
                          <span>مسار متسلسل <span className="block text-xs text-neutral-500">لا تُنجز خطوة قبل إنجاز ما قبلها، وتظهر الخطوات اللاحقة مقفلة.</span></span>
                        </label>
                      </div>
                    </details>
                    {orgSections.length > 0 && (() => {
                      const tpl = readTemplates(s.handoffTemplates);
                      return (
                        <details className="rounded-xl border border-neutral-100 p-3">
                          <summary className="cursor-pointer select-none text-sm font-semibold">
                            طلبات تلقائية لإدارات أخرى <span className="text-xs font-normal text-neutral-500">({tpl.length ? `${tpl.length} مع كل معاملة` : "لا يوجد"})</span>
                          </summary>
                          <div className="mt-3"><TemplatesEditor initial={tpl} sections={orgSections} disabled={!manage} service={s.name} /></div>
                        </details>
                      );
                    })()}
                    {manage && <button className="btn-secondary !px-3 !py-1.5 !text-xs">حفظ</button>}
                  </form>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </div>
  );
}
