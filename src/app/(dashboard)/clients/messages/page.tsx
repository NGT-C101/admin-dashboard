import Link from "next/link";
import { MessageSquareText, Send, Users } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import VarChips from "@/components/clients/VarChips";
import { can, requireSection } from "@/lib/auth";
import { clientTags } from "@/lib/client-ops";
import { type SegmentFilter, messageVars, pickCompany, segmentClients } from "@/lib/client-service";
import { TEMPLATE_CATEGORIES, countAr, renderTemplate } from "@/lib/client-service-labels";
import { CLIENT_STATUS_LABELS, NITAQAT_OPTIONS, whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { deleteTemplate, saveTemplate, toggleTemplate } from "../message-actions";

export const metadata = { title: "رسائل العملاء" };
type SP = SegmentFilter & { t?: string; edit?: string; nophone?: string; run?: string };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const edit = can(user, "clients", "EDIT"), manage = can(user, "clients", "MANAGE");
  const [templates, tags, managers, cities] = await Promise.all([
    db.messageTemplate.findMany({ where: { category: { not: "ردود المعاملات" } }, orderBy: [{ active: "desc" }, { usedCount: "desc" }, { title: "asc" }], include: { createdBy: { select: { name: true } } } }),
    clientTags(60),
    db.user.findMany({ where: { active: true, managedClients: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.client.findMany({ where: { archivedAt: null, city: { not: null } }, distinct: ["city"], select: { city: true }, orderBy: { city: "asc" } }),
  ]);
  const active = templates.filter((t) => t.active);
  const tpl = active.find((t) => t.id === sp.t) ?? null;
  const editing = sp.edit ? templates.find((t) => t.id === sp.edit) : undefined;
  const filter: SegmentFilter = { status: sp.status, tag: sp.tag, manager: sp.manager, city: sp.city, nitaqat: sp.nitaqat, cr: sp.cr, vip: sp.vip, q: sp.q?.trim().slice(0, 80) };
  const run = sp.run === "1";
  const clients = run ? await segmentClients(filter) : [];
  const ids = clients.map((c) => c.id);
  const lastWa = ids.length ? await db.interaction.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, type: "WHATSAPP" }, _max: { occurredAt: true } }) : [];
  const withPhone = clients.filter((c) => whatsappLink(c.phone ?? c.phone2));
  const sendQ = (c: (typeof clients)[number]) => {
    const co = pickCompany(c, filter);
    return new URLSearchParams({ c: c.id, t: tpl!.id, ...(co ? { co: co.id } : {}) });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="رسائل العملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "رسائل العملاء" }]} />
      <p className="text-sm text-navy-100">قوالب رسائل جاهزة بمتغيرات (اسم العميل، الشركة، تاريخ انتهاء السجل…) تُرسل عبر واتساب لعميل واحد أو لشريحة مختارة، وتُسجَّل كل رسالة تلقائياً في سجل التواصل.</p>
      {sp.nophone && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">لا يوجد رقم جوال صالح لهذا العميل.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="قوالب فعّالة" value={active.length} icon={MessageSquareText} />
        <Kpi label="رسائل أُرسلت من القوالب" value={templates.reduce((s, t) => s + t.usedCount, 0)} icon={Send} />
        {run && <Kpi label="عملاء في الشريحة" value={clients.length} icon={Users} hint={`${withPhone.length} لديهم جوال`} />}
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">الإرسال لشريحة من العملاء</h2>
        <form className="space-y-3">
          <input type="hidden" name="run" value="1" />
          <FieldGrid>
            <Field label="القالب">
              <select name="t" defaultValue={tpl?.id ?? ""} className="input">
                <option value="">اختر القالب</option>
                {active.map((t) => <option key={t.id} value={t.id}>{t.title}{t.category ? ` (${t.category})` : ""}</option>)}
              </select>
            </Field>
            <Field label="حالة العميل">
              <select name="status" defaultValue={sp.status ?? ""} className="input">
                <option value="">الكل</option>
                {Object.entries(CLIENT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="التصنيف">
              <select name="tag" defaultValue={sp.tag ?? ""} className="input">
                <option value="">الكل</option>
                {tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} ({t.count})</option>)}
              </select>
            </Field>
            <Field label="مدير الحساب">
              <select name="manager" defaultValue={sp.manager ?? ""} className="input">
                <option value="">الكل</option>
                <option value="none">بلا مدير حساب</option>
                {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            <Field label="المدينة">
              <select name="city" defaultValue={sp.city ?? ""} className="input">
                <option value="">الكل</option>
                {cities.map((c) => <option key={c.city} value={c.city!}>{c.city}</option>)}
              </select>
            </Field>
            <Field label="نطاق إحدى شركاته">
              <select name="nitaqat" defaultValue={sp.nitaqat ?? ""} className="input">
                <option value="">الكل</option>
                {NITAQAT_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Field>
            <Field label="سجل تجاري ينتهي خلال">
              <select name="cr" defaultValue={sp.cr ?? ""} className="input">
                <option value="">بلا شرط</option>
                {[30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} يوماً (أو منتهٍ)</option>)}
              </select>
            </Field>
            <Field label="بحث بالاسم أو الجوال">
              <input name="q" defaultValue={sp.q ?? ""} className="input" />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" name="vip" value="1" defaultChecked={sp.vip === "1"} className="size-4 accent-brand-600" /> العملاء المميزون فقط
            </label>
          </FieldGrid>
          <button className="btn-primary">عرض الشريحة</button>
        </form>

        {run && (
          clients.length === 0 ? <p className="text-sm text-neutral-500">لا يوجد عملاء مطابقون.</p> : (
            <div className="space-y-3">
              {!tpl && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">اختر قالباً لعرض نص كل رسالة وزر الإرسال.</p>}
              {tpl && (
                <p className="text-xs text-neutral-500">
                  اضغط «إرسال» أمام كل عميل لفتح محادثة واتساب بالرسالة الجاهزة في نافذة جديدة؛ تُسجَّل الرسالة في سجل تواصل العميل.
                  {clients.length >= 300 && " تُعرض أول 300 عميل فقط، ضيّق الشريحة لعرض البقية."}
                </p>
              )}
              <ul className="divide-y divide-neutral-100">
                {clients.map((c) => {
                  const co = pickCompany(c, filter);
                  const ok = !!whatsappLink(c.phone ?? c.phone2);
                  const last = lastWa.find((x) => x.clientId === c.id)?._max.occurredAt;
                  return (
                    <li key={c.id} className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm">
                          <Link href={`/clients/directory/${c.id}`} className="link font-medium">{c.name}</Link>
                          {co && <span className="text-neutral-500"> · {co.name}</span>}
                          {c.phone && <span dir="ltr" className="ms-2 text-xs text-neutral-500">{c.phone}</span>}
                        </p>
                        {last && <p className="text-xs text-neutral-500">آخر رسالة واتساب: {formatDate(last)}</p>}
                        {tpl && (
                          <details className="text-xs text-neutral-600">
                            <summary className="cursor-pointer select-none text-neutral-500">معاينة الرسالة</summary>
                            <p className="mt-1 whitespace-pre-line break-words rounded-lg bg-neutral-50 p-2">{renderTemplate(tpl.body, messageVars(c, co))}</p>
                          </details>
                        )}
                      </div>
                      {tpl && edit && (ok
                        ? <a href={`/clients/messages/send?${sendQ(c)}`} target="_blank" rel="noopener" className="btn-primary !px-3 !py-1.5 !text-xs shrink-0"><Send size={14} /> إرسال</a>
                        : <span className="shrink-0 text-xs text-rose-600">لا يوجد جوال</span>)}
                    </li>
                  );
                })}
              </ul>
            </div>
          )
        )}
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">قوالب الرسائل</h2>
        {templates.length === 0 ? <p className="text-sm text-neutral-500">لا توجد قوالب بعد. أضف أول قالب من الأسفل.</p> : (
          <ul className="divide-y divide-neutral-100">
            {templates.map((t) => (
              <li key={t.id} className="min-w-0 space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.title}</span>
                  {t.category && <Badge className="bg-sky-50 text-sky-700 ring-sky-200">{t.category}</Badge>}
                  {!t.active && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوف</Badge>}
                  <span className="text-xs text-neutral-500">{t.usedCount ? `استُخدم ${countAr(t.usedCount, ["مرة واحدة", "مرتين", "مرات", "مرة"])}` : "لم يُستخدم بعد"} · {t.createdBy.name}</span>
                  <span className="ms-auto flex flex-wrap items-center gap-2 text-xs">
                    {t.active && <Link href={`/clients/messages?t=${t.id}&run=1`} className="link">إرسال</Link>}
                    {edit && <Link href={`/clients/messages?edit=${t.id}#tpl-form`} className="link">تعديل</Link>}
                    {manage && <form action={toggleTemplate}><input type="hidden" name="id" value={t.id} /><button className="link">{t.active ? "إيقاف" : "تفعيل"}</button></form>}
                    {manage && <ConfirmForm action={deleteTemplate} fields={{ id: t.id }} confirm={`حذف القالب «${t.title}»؟`} label="حذف" className="text-rose-600 hover:underline" />}
                  </span>
                </div>
                <p className="whitespace-pre-line break-words text-sm text-neutral-600">{t.body}</p>
              </li>
            ))}
          </ul>
        )}
        {edit && (
          <div id="tpl-form">
            <Collapsible label={editing ? `تعديل القالب «${editing.title}»` : "إضافة قالب جديد"} defaultOpen={!!editing || templates.length === 0}>
              <ActionForm action={saveTemplate} submitLabel={editing ? "حفظ التعديلات" : "إضافة القالب"} resetOnSuccess={!editing}>
                {editing && <input type="hidden" name="id" value={editing.id} />}
                <FieldGrid>
                  <Field label="عنوان القالب *"><input name="title" required maxLength={120} defaultValue={editing?.title} placeholder="مثال: تذكير بتجديد السجل التجاري" className="input" /></Field>
                  <Field label="التصنيف">
                    <input name="category" list="tpl-cats" maxLength={40} defaultValue={editing?.category ?? ""} className="input" />
                    <datalist id="tpl-cats">{TEMPLATE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
                  </Field>
                  <Field label="نص الرسالة *" wide>
                    <textarea name="body" required rows={6} maxLength={2000} defaultValue={editing?.body}
                      placeholder={"السلام عليكم ورحمة الله وبركاته،\nالأستاذ/ة {{اسم_العميل}} المحترم/ة،\nنود تذكيركم بأن السجل التجاري لـ {{الشركة}} ينتهي في {{انتهاء_السجل}}…"} className="input" />
                  </Field>
                </FieldGrid>
                <div className="space-y-1">
                  <p className="text-xs text-neutral-500">اضغط على متغير لإدراجه في موضع المؤشر؛ يُستبدل تلقائياً ببيانات كل عميل عند الإرسال.</p>
                  <VarChips />
                </div>
                {editing && <Link href="/clients/messages" className="link text-sm">إلغاء التعديل</Link>}
              </ActionForm>
            </Collapsible>
          </div>
        )}
      </section>
    </div>
  );
}
