import { ArrowDown, ArrowUp, Zap } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import RuleFields from "@/components/RuleFields";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { TRIGGER_TIMED, describeRule } from "@/lib/tx-rule-labels";
import { deleteRule, moveRule, saveRule, toggleRule } from "../rules-actions";

export const metadata = { title: "قواعد الأتمتة" };

const EXAMPLES = [
  "عند إنشاء معاملة ← إذا كانت الجهة «وزارة التجارة» ← أسندها إلى الموظف المختص بها",
  "عند تأخر المعاملة 3 أيام ← إذا كانت الأولوية عاجلة ← أشعر المدير المباشر للمسؤول",
  "عند نقل المعاملة إلى «عرض سعر» ← أضف خطوة «إرسال العرض للعميل ومتابعة رده»",
  "عند رفع العميل مستنداً ← إذا كانت بانتظار العميل ← أعدها إلى «قيد الدراسة»",
  "عند بقائها بانتظار العميل 7 أيام ← أشعر مسؤول خدمة العملاء للتواصل",
];

export default async function RulesPage() {
  const user = await requireSection("requests");
  const manage = can(user, "requests", "MANAGE");
  const [rules, stages, services, entities, users] = await Promise.all([
    db.txRule.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }], include: { createdBy: { select: { name: true } } } }),
    db.stage.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    db.serviceType.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.govEntity.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const names = {
    stages: new Map(stages.map((x) => [x.id, x.name])), services: new Map(services.map((x) => [x.id, x.name])),
    entities: new Map(entities.map((x) => [x.id, x.name])), users: new Map(users.map((x) => [x.id, x.name])),
  };
  const opts = { stages, services, entities, users };
  const active = rules.filter((r) => r.active).length;
  const runs = rules.reduce((n, r) => n + r.runCount, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="قواعد الأتمتة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "قواعد الأتمتة" }]} />
      <div className="card p-4 text-sm text-navy-100">
        <p className="flex items-center gap-2 font-semibold text-gold-500"><Zap size={16} /> اجعل المنصة تنفّذ الأعمال المتكررة عنك</p>
        <p className="mt-1">كل قاعدة جملة من ثلاثة أجزاء: <b>عند</b> حدث ← <b>إذا</b> تحققت شروط ← <b>نفّذ</b> إجراء. تُنفَّذ القواعد بالترتيب، ويُسجَّل كل تنفيذ في سجل المعاملة بعلامة ⚙️، ولا يُطلق إجراءُ قاعدةٍ قاعدةً أخرى منعاً للحلقات. القواعد الزمنية (التأخر والانتظار) تُفحص مع التذكيرات اليومية وتعمل مرة واحدة لكل معاملة.</p>
        <p className="mt-2 text-xs text-neutral-500">{rules.length} قاعدة · {active} مفعّلة · نُفّذت {runs} مرة</p>
      </div>
      {manage && (
        <Collapsible label="إضافة قاعدة">
          <ActionForm action={saveRule} submitLabel="إضافة القاعدة"><RuleFields {...opts} /></ActionForm>
          <div className="mt-4 text-xs text-neutral-500">
            <p className="font-semibold">أمثلة:</p>
            <ul className="mt-1 list-disc space-y-0.5 ps-5">{EXAMPLES.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        </Collapsible>
      )}
      {rules.length === 0 ? <p className="card p-6 text-sm text-neutral-500">لا توجد قواعد بعد.{manage && " أضف أول قاعدة من الأعلى."}</p> : (
        <ol className="space-y-3">
          {rules.map((r, i) => {
            const d = describeRule(r, names);
            return (
              <li key={r.id} className={`card min-w-0 p-4 ${r.active ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      <span className="me-2 text-neutral-500">{i + 1}.</span>{r.name}{" "}
                      {!r.active && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوفة</Badge>}
                      {TRIGGER_TIMED.includes(r.trigger) && <Badge className="ms-1 bg-sky-50 text-sky-700 ring-sky-200">يومية</Badge>}
                    </p>
                    <p className="mt-1 text-sm leading-7">
                      <span className="text-gold-500">{d.when}</span> ← <span>{d.ifs}</span> ← <span className="font-semibold">{d.then}</span>
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      نُفّذت {r.runCount} مرة{r.lastRunAt && ` · آخرها ${formatDateTime(r.lastRunAt)}`} · أنشأها {r.createdBy.name}
                    </p>
                  </div>
                  {manage && (
                    <div className="flex flex-wrap items-center gap-2">
                      <form action={moveRule}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="up" /><button disabled={i === 0} aria-label="تقديم" className="btn-secondary !p-1 disabled:opacity-30"><ArrowUp size={14} /></button></form>
                      <form action={moveRule}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="down" /><button disabled={i === rules.length - 1} aria-label="تأخير" className="btn-secondary !p-1 disabled:opacity-30"><ArrowDown size={14} /></button></form>
                      <form action={toggleRule}><input type="hidden" name="id" value={r.id} /><button className="btn-secondary !px-3 !py-1 !text-xs">{r.active ? "إيقاف" : "تفعيل"}</button></form>
                      <form action={deleteRule}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-rose-600 hover:underline">حذف</button></form>
                    </div>
                  )}
                </div>
                {manage && (
                  <details className="mt-2">
                    <summary className="cursor-pointer select-none text-sm text-brand-700">تعديل</summary>
                    <ActionForm action={saveRule} submitLabel="حفظ" resetOnSuccess={false} className="mt-3"><RuleFields r={r} {...opts} /></ActionForm>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
