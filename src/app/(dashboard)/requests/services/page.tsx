import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysAr } from "@/lib/tx-workflow";
import { saveServiceWorkflow } from "../workflow-actions";

const DEPARTMENTS = ["التأسيس والاستثمار", "الخدمات الحكومية", "الموارد البشرية", "التراخيص الصناعية", "الخدمات المالية"];

export const metadata = { title: "مدد الخدمات وخطوات العمل" };

export default async function ServicesWorkflowPage() {
  const user = await requireSection("requests");
  const manage = can(user, "requests", "MANAGE");
  const [services, entities, stats] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true, govEntityId: true, slaDays: true, steps: true, department: true } }),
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
      <PageHeader title="مدد الخدمات وخطوات العمل" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مدد الخدمات وخطوات العمل" }]} />
      <p className="text-sm text-navy-100">
        القسم يجمع الخدمات في مؤشرات «برج المراقبة». المدة المعيارية تحدّد الموعد المستهدف تلقائياً عند فتح معاملة للخدمة دون موعد، وخطوات العمل تُنسخ إلى المعاملة كقائمة مهام يتابع الموظف إنجازها.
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
                  <form action={saveServiceWorkflow} className="grid gap-3 md:grid-cols-[minmax(0,14rem)_8rem_11rem_minmax(0,1fr)_auto] md:items-start">
                    <input type="hidden" name="id" value={s.id} />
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
                    <label className="text-xs text-neutral-500">خطوات العمل (خطوة في كل سطر)
                      <textarea name="steps" rows={Math.min(8, Math.max(2, s.steps.length + 1))} defaultValue={s.steps.join("\n")} disabled={!manage}
                        className="input mt-1 text-sm" placeholder={"مثال:\nاستلام المستندات من العميل\nرفع الطلب على المنصة\nسداد الرسوم\nاستلام المخرج"} aria-label={`خطوات العمل لخدمة ${s.name}`} />
                    </label>
                    {manage && <button className="btn-secondary !px-3 !py-1.5 !text-xs md:mt-5">حفظ</button>}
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
