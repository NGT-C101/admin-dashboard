// تخصيص قوائم التهيئة وإنهاء الخدمة: كل خطوة بجهة مسؤولة وموعد بالأيام من تاريخ المباشرة أو الإنهاء
import type { LifecycleKind, TaskOwner } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { OWNER_LABELS, OWNER_STYLES } from "@/lib/onboarding";
import { templatesFor } from "@/lib/onboarding-server";
import { saveTemplateItem, toggleTemplateItem } from "../../onboarding-actions";

export const metadata = { title: "قوالب التهيئة وإنهاء الخدمة" };

const KINDS: { kind: LifecycleKind; label: string; base: string }[] = [
  { kind: "ONBOARDING", label: "قائمة التهيئة (موظف جديد)", base: "من تاريخ المباشرة" },
  { kind: "OFFBOARDING", label: "قائمة إنهاء الخدمة", base: "من تاريخ بدء الإنهاء" },
];

function ItemFields({ kind, item }: { kind: LifecycleKind; item?: { id: string; title: string; owner: TaskOwner; dueOffset: number; order: number } }) {
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      {item && <input type="hidden" name="id" value={item.id} />}
      {item && <input type="hidden" name="order" value={item.order} />}
      <input name="title" defaultValue={item?.title} required minLength={3} maxLength={200} placeholder="الخطوة" aria-label="الخطوة" className="input min-w-0 flex-1" />
      <select name="owner" defaultValue={item?.owner ?? "HR"} aria-label="الجهة المسؤولة" className="input w-36">
        {(Object.keys(OWNER_LABELS) as TaskOwner[]).map((o) => <option key={o} value={o}>{OWNER_LABELS[o]}</option>)}
      </select>
      <label className="flex items-center gap-1 text-xs text-neutral-600">اليوم
        <input name="dueOffset" type="number" min={-30} max={180} defaultValue={item?.dueOffset ?? 0} aria-label="الموعد بالأيام" className="input w-20" />
      </label>
    </>
  );
}

export default async function TemplatesPage() {
  await requireSection("employees", "MANAGE");
  const lists = await Promise.all(KINDS.map(async (k) => ({ ...k, items: await templatesFor(k.kind) })));
  return (
    <div className="space-y-6">
      <PageHeader title="قوالب التهيئة وإنهاء الخدمة" subtitle="تُنسخ الخطوات المفعّلة إلى ملف الموظف عند بدء القائمة؛ تعديل القالب لا يغيّر القوائم التي بدأت"
        crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "التهيئة وفترة التجربة", href: "/employees/onboarding" }, { label: "القوالب" }]} />
      {lists.map((l) => (
        <section key={l.kind} className="card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-bold">{l.label}</h2>
            <span className="text-xs text-neutral-500">الموعد بالأيام {l.base} (0 = اليوم نفسه، والسالب قبله)</span>
          </div>
          <ul className="divide-y divide-neutral-100">
            {l.items.map((it) => (
              <li key={it.id} className={`flex flex-wrap items-center gap-2 py-2 ${it.active ? "" : "opacity-50"}`}>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${OWNER_STYLES[it.owner]}`}>{OWNER_LABELS[it.owner]}</span>
                <ActionForm action={saveTemplateItem} submitLabel="حفظ" resetOnSuccess={false} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <ItemFields kind={l.kind} item={it} />
                </ActionForm>
                <form action={toggleTemplateItem}>
                  <input type="hidden" name="id" value={it.id} />
                  <button className="btn-secondary text-xs">{it.active ? "إيقاف" : "تفعيل"}</button>
                </form>
              </li>
            ))}
          </ul>
          <div className="rounded-xl bg-neutral-50 p-3">
            <p className="mb-2 text-xs font-semibold text-neutral-600">إضافة خطوة</p>
            <ActionForm action={saveTemplateItem} submitLabel="إضافة" className="flex flex-wrap items-center gap-2">
              <ItemFields kind={l.kind} />
            </ActionForm>
          </div>
        </section>
      ))}
    </div>
  );
}
