import Link from "next/link";
import type { TxTemplate } from "@prisma/client";
import { Plus } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { PRIORITY_LABELS } from "@/lib/transactions";
import { deleteTemplate, saveTemplate, toggleTemplate } from "../tools-actions";
import { loadTxOptions } from "../fields";

export const metadata = { title: "قوالب المعاملات" };

type Opts = Awaited<ReturnType<typeof loadTxOptions>>;

function TplFields({ t, o, entities }: { t?: TxTemplate; o: Opts; entities: Map<string, string> }) {
  const services = Object.entries(Object.groupBy(o.serviceTypes, (s) => (s.govEntityId ? entities.get(s.govEntityId) : null) ?? "خدمات عامة"));
  return (
    <FieldGrid>
      {t && <input type="hidden" name="id" value={t.id} />}
      <Field label="اسم القالب *"><input name="name" required maxLength={80} defaultValue={t?.name} placeholder="مثال: تأسيس شركة ذات مسؤولية محدودة" className="input" /></Field>
      <Field label="عنوان المعاملة المقترح *"><input name="title" required maxLength={200} defaultValue={t?.title} placeholder="مثال: تأسيس شركة — " className="input" /></Field>
      <Field label="الخدمة">
        <select name="serviceTypeId" defaultValue={t?.serviceTypeId ?? ""} className="input">
          <option value="">—</option>
          {services.map(([g, list]) => <optgroup key={g} label={g}>{list!.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </select>
      </Field>
      <Field label="المسؤول المقترح">
        <select name="assigneeId" defaultValue={t?.assigneeId ?? ""} className="input">
          <option value="">توزيع تلقائي</option>
          {o.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="الأولوية">
        <select name="priority" defaultValue={t?.priority ?? "NORMAL"} className="input">
          {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="أتعاب المكتب (ريال)"><input name="fee" inputMode="decimal" dir="ltr" defaultValue={t?.fee?.toString() ?? ""} className="input" /></Field>
      <Field label="الرسوم الحكومية (ريال)"><input name="govFees" inputMode="decimal" dir="ltr" defaultValue={t?.govFees?.toString() ?? ""} className="input" /></Field>
      <Field label="التفاصيل" wide><textarea name="description" rows={2} defaultValue={t?.description ?? ""} className="input" /></Field>
      <Field label="خطوات العمل (خطوة في كل سطر — تحل محل خطوات الخدمة، اتركها فارغة لاستخدام خطوات الخدمة)" wide>
        <textarea name="steps" rows={4} defaultValue={t?.steps.join("\n") ?? ""} className="input" />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
        <input type="checkbox" name="confidential" defaultChecked={t?.confidential} className="size-4 accent-brand-600" /> معاملة سرية
      </label>
    </FieldGrid>
  );
}

export default async function TemplatesPage() {
  const user = await requireSection("requests");
  const edit = can(user, "requests", "EDIT");
  const manage = can(user, "requests", "MANAGE");
  const [list, o] = await Promise.all([
    db.txTemplate.findMany({
      orderBy: [{ active: "desc" }, { useCount: "desc" }, { name: "asc" }],
      include: { serviceType: { select: { name: true } }, assignee: { select: { name: true } }, createdBy: { select: { name: true } } },
    }),
    loadTxOptions(db),
  ]);
  const entities = new Map(o.govEntities.map((e) => [e.id, e.name]));

  return (
    <div className="space-y-6">
      <PageHeader title="قوالب المعاملات" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "قوالب المعاملات" }]} />
      <p className="text-sm text-navy-100">
        قوالب جاهزة للمعاملات المتكررة: تختار القالب عند إنشاء معاملة جديدة فيُعبَّأ العنوان والخدمة والأتعاب والأولوية والمسؤول وخطوات العمل، وتكمل الشركة فقط.
      </p>
      {edit && <Collapsible label="إضافة قالب">
        <ActionForm action={saveTemplate} submitLabel="إضافة"><TplFields o={o} entities={entities} /></ActionForm>
      </Collapsible>}
      {list.length === 0 ? <p className="card p-6 text-sm text-neutral-500">لا توجد قوالب بعد.</p> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((t) => {
            const mine = t.createdById === user.id || manage;
            return (
              <li key={t.id} className={`card min-w-0 p-4 ${t.active ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{t.name} {!t.active && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوف</Badge>}</p>
                    <p className="text-sm text-neutral-600">{t.title}</p>
                    <p className="mt-1 text-xs text-neutral-500">
                      {[t.serviceType?.name, t.assignee?.name ?? "توزيع تلقائي", t.priority !== "NORMAL" && PRIORITY_LABELS[t.priority], t.fee && `أتعاب ${formatSAR(t.fee)}`, t.steps.length > 0 && `${t.steps.length} خطوات`, t.confidential && "سرية"].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-[11px] text-neutral-400">استُخدم {t.useCount} مرة · أنشأه {t.createdBy.name}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {edit && t.active && <Link href={`/requests/all/new?template=${t.id}`} className="btn-primary !px-3 !py-1 !text-xs"><Plus size={13} /> معاملة منه</Link>}
                    {edit && mine && <form action={toggleTemplate}><input type="hidden" name="id" value={t.id} /><button className="btn-secondary !px-3 !py-1 !text-xs">{t.active ? "إيقاف" : "تفعيل"}</button></form>}
                    {edit && mine && <form action={deleteTemplate}><input type="hidden" name="id" value={t.id} /><button className="text-xs text-rose-600 hover:underline">حذف</button></form>}
                  </div>
                </div>
                {edit && mine && (
                  <details className="mt-2">
                    <summary className="cursor-pointer select-none text-sm text-brand-700">تعديل</summary>
                    <ActionForm action={saveTemplate} submitLabel="حفظ" resetOnSuccess={false} className="mt-3"><TplFields t={t} o={o} entities={entities} /></ActionForm>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
