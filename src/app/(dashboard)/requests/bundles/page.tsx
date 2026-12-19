// باقات الخدمات: عدة خدمات بسعر واحد، تُفتح لشركة كمعاملة أم وتحتها معاملة لكل خدمة
import Link from "next/link";
import { Package, Plus } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { BUNDLE_MAX_ITEMS, bundleSaving } from "@/lib/service-insights";
import { deleteBundle, saveBundle, toggleBundle } from "../bundle-actions";

export const metadata = { title: "باقات الخدمات" };

type Svc = { id: string; name: string; stdFee: unknown; govEntity: { name: string } | null };

function BundleForm({ services, b }: { services: Svc[]; b?: { id: string; name: string; description: string | null; price: string; ids: string[] } }) {
  const groups = Object.entries(Object.groupBy(services, (s) => s.govEntity?.name ?? "خدمات عامة"));
  return (
    <ActionForm action={saveBundle} submitLabel={b ? "حفظ التعديل" : "إضافة الباقة"} resetOnSuccess={!b}>
      {b && <input type="hidden" name="id" value={b.id} />}
      <FieldGrid>
        <Field label="اسم الباقة *"><input name="name" required minLength={3} maxLength={80} defaultValue={b?.name} placeholder="مثال: تأسيس شركة متكامل" className="input" /></Field>
        <Field label="سعر الباقة (ريال) *"><input name="price" required inputMode="decimal" dir="ltr" defaultValue={b?.price} className="input" /></Field>
        <Field label="وصف مختصر" wide><textarea name="description" rows={2} maxLength={400} defaultValue={b?.description ?? ""} className="input" /></Field>
      </FieldGrid>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold">خدمات الباقة * <span className="text-xs font-normal text-neutral-500">(من 2 إلى {BUNDLE_MAX_ITEMS} — تُفتح المعاملات بنفس الترتيب)</span></legend>
        <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-neutral-100 p-3">
          {groups.map(([g, list]) => (
            <div key={g}>
              <p className="mb-1 text-xs font-bold text-neutral-500">{g}</p>
              <div className="grid gap-1 sm:grid-cols-2">
                {list!.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="serviceIds" value={s.id} defaultChecked={b?.ids.includes(s.id)} className="size-4 accent-brand-600" />
                    <span className="flex-1">{s.name}</span>
                    {s.stdFee != null && <span className="text-xs tabular-nums text-neutral-500">{formatSAR(Number(s.stdFee))}</span>}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}

export default async function BundlesPage() {
  const user = await requireSection("requests");
  const edit = can(user, "requests", "EDIT"), manage = can(user, "requests", "MANAGE");
  const [bundles, services] = await Promise.all([
    db.serviceBundle.findMany({
      where: manage ? {} : { active: true },
      orderBy: [{ active: "desc" }, { order: "asc" }, { name: "asc" }],
      include: { items: { orderBy: { order: "asc" }, include: { serviceType: { select: { id: true, name: true, stdFee: true, active: true } } } }, _count: { select: { transactions: true } } },
    }),
    manage ? db.serviceType.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true, stdFee: true, govEntity: { select: { name: true } } } }) : [],
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="باقات الخدمات" subtitle="عدة خدمات بسعر واحد — تُفتح للعميل بضغطة كمعاملة رئيسية وتحتها معاملة لكل خدمة، ويُوزَّع السعر عليها بنسبة أتعابها المعتادة."
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مكتبة الإجراءات", href: "/requests/library" }, { label: "باقات الخدمات" }]} />

      {manage && (
        <Collapsible label="باقة جديدة" defaultOpen={bundles.length === 0}>
          <div className="card p-5"><BundleForm services={services} /></div>
        </Collapsible>
      )}

      {bundles.length === 0 ? (
        <div className="card p-8 text-center text-sm text-neutral-600">
          <Package className="mx-auto mb-2 text-neutral-400" size={28} aria-hidden="true" />
          لا توجد باقات بعد{manage ? " — أضف أول باقة من «باقة جديدة»." : "."}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          {bundles.map((b) => {
            const price = Number(b.price);
            const stdSum = b.items.reduce((a, i) => a + Number(i.serviceType.stdFee ?? 0), 0);
            const missing = b.items.some((i) => i.serviceType.stdFee == null);
            const saving = missing ? null : bundleSaving(price, stdSum);
            const inactive = b.items.filter((i) => !i.serviceType.active).length;
            return (
              <section key={b.id} className={`card space-y-3 p-5 ${b.active ? "" : "opacity-70"}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-base font-bold text-navy-900">{b.name}{!b.active && <span className="ms-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600">موقوفة</span>}</h2>
                    {b.description && <p className="text-sm text-neutral-600">{b.description}</p>}
                  </div>
                  <div className="text-end">
                    <div className="stat-value text-xl text-navy-900">{formatSAR(price)}</div>
                    {saving && saving.amount > 0 && <div className="text-xs font-semibold text-emerald-700">توفير {saving.pct}% ({formatSAR(saving.amount)})</div>}
                    {saving && saving.amount < 0 && <div className="text-xs font-semibold text-amber-700">أعلى من مجموع الأسعار المعتادة</div>}
                  </div>
                </div>
                <ol className="space-y-1 text-sm">
                  {b.items.map((i, n) => (
                    <li key={i.id} className="flex items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">{n + 1}</span>
                      <Link href={`/requests/library/${i.serviceType.id}`} prefetch={false} className={`flex-1 hover:underline ${i.serviceType.active ? "" : "text-neutral-400 line-through"}`}>{i.serviceType.name}</Link>
                      <span className="text-xs tabular-nums text-neutral-500">{i.serviceType.stdFee != null ? formatSAR(Number(i.serviceType.stdFee)) : "بدون سعر معتاد"}</span>
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-neutral-500">
                  {!missing && <>مجموع الأسعار المعتادة {formatSAR(stdSum)} · </>}فُتحت {b._count.transactions} مرة
                  {inactive > 0 && <span className="text-amber-700"> · {inactive} خدمة موقوفة لن تُفتح</span>}
                </p>
                <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3">
                  {edit && b.active && <Link href={`/requests/bundles/${b.id}/open`} prefetch={false} className="btn-primary !px-3 !py-1.5 !text-xs"><Plus size={14} /> فتح لعميل</Link>}
                  {manage && <ConfirmForm action={toggleBundle} fields={{ id: b.id }} confirm={b.active ? "إيقاف الباقة؟ لن تظهر للموظفين." : "إعادة تفعيل الباقة؟"} label={b.active ? "إيقاف" : "تفعيل"} className="btn-secondary !px-3 !py-1.5 !text-xs" />}
                  {manage && <ConfirmForm action={deleteBundle} fields={{ id: b.id }} confirm={b._count.transactions ? "فُتحت من هذه الباقة معاملات، لذلك ستُوقف بدل الحذف. متابعة؟" : "حذف الباقة نهائياً؟"} label="حذف" className="ms-auto text-xs text-rose-600 hover:underline" />}
                </div>
                {manage && (
                  <Collapsible label="تعديل الباقة">
                    <BundleForm services={services} b={{ id: b.id, name: b.name, description: b.description, price: b.price.toString(), ids: b.items.map((i) => i.serviceType.id) }} />
                  </Collapsible>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
