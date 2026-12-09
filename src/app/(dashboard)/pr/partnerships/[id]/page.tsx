import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe, Mail, MessageCircle, Phone, Star } from "lucide-react";
import { ActivityForm, AgreementForm, ContactForm, OrgForm } from "@/components/pr/PartnerForms";
import PrFiles from "@/components/pr/PrFiles";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  ACTIVITY_KIND_LABELS, AGREEMENT_KIND_LABELS, AGREEMENT_STATE_LABELS, AGREEMENT_STATE_STYLES, EVENT_VIEW_LABELS, EVENT_VIEW_STYLES,
  ORG_KIND_LABELS, RELATION_LABELS, RELATION_STYLES, agreementNumber, agreementState, eventView, orgNumber,
} from "@/lib/pr";
import { riyadhToday } from "@/lib/time";
import { deleteActivity, deleteAgreement, deleteContact, deleteOrg, terminateAgreement, toggleNextDone } from "../../partner-actions";

export default async function OrgPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const { id } = await params;
  const o = await db.prOrg.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } }, createdBy: { select: { name: true } }, govEntity: { select: { id: true, name: true } },
      contacts: { orderBy: [{ primary: "desc" }, { name: "asc" }] },
      agreements: { orderBy: { startDate: "desc" }, include: { files: true, createdBy: { select: { name: true } } } },
      activities: { orderBy: { date: "desc" }, take: 100, include: { user: { select: { name: true } }, contact: { select: { name: true } } } },
      events: { orderBy: { startAt: "desc" }, take: 10, select: { id: true, title: true, startAt: true, endAt: true, status: true } },
      _count: { select: { mentions: true } },
    },
  });
  if (!o) notFound();
  const today = riyadhToday();
  const back = `/pr/partnerships/${o.id}`;
  const [users, entities, txCount] = await Promise.all([
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.govEntity.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    o.govEntityId && can(user, "requests") ? db.transaction.count({ where: { govEntityId: o.govEntityId } }) : null,
  ]);
  const deletable = manage && !o.agreements.length && !o.events.length && !o._count.mentions;

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader title={o.name} crumbs={[{ label: "الجهات والشراكات", href: "/pr/partnerships" }, { label: orgNumber(o.number) }]}
        actions={<Badge className={RELATION_STYLES[o.relation]}>{o.relation === "STRATEGIC" && <Star size={12} className="inline" />} {RELATION_LABELS[o.relation]}</Badge>} />

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="inline text-neutral-500">الرقم: </dt><dd className="inline" dir="ltr">{orgNumber(o.number)}</dd></div>
          <div><dt className="inline text-neutral-500">النوع: </dt><dd className="inline">{ORG_KIND_LABELS[o.kind]}</dd></div>
          <div><dt className="inline text-neutral-500">المدينة: </dt><dd className="inline">{o.city ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">مسؤول العلاقة: </dt><dd className="inline">{o.owner?.name ?? "—"}</dd></div>
          {o.govEntity && <div><dt className="inline text-neutral-500">في كتالوج الخدمات: </dt><dd className="inline">{o.govEntity.name}{txCount != null && <> — <Link href={`/requests/all?entity=${o.govEntity.id}&status=all`} className="link">{txCount} معاملة</Link></>}</dd></div>}
          {o.address && <div className="sm:col-span-2"><dt className="inline text-neutral-500">العنوان: </dt><dd className="inline">{o.address}</dd></div>}
          <div className="sm:col-span-2 lg:col-span-3 text-xs text-neutral-500">أضافها {o.createdBy.name} — {formatDate(o.createdAt)}{!o.active && " · الجهة غير نشطة"}</div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {o.phone && <a href={`tel:${o.phone}`} className="btn-secondary !py-1.5 text-xs"><Phone size={14} /> <span dir="ltr">{o.phone}</span></a>}
          {o.email && <a href={`mailto:${o.email}`} className="btn-secondary !py-1.5 text-xs"><Mail size={14} /> <span dir="ltr">{o.email}</span></a>}
          {o.website && <a href={o.website} target="_blank" rel="noopener noreferrer" className="btn-secondary !py-1.5 text-xs"><Globe size={14} /> الموقع</a>}
        </div>
        {o.notes && <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm">{o.notes}</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <div className="space-y-6">
          {/* سجل التواصل */}
          <section className="card p-5 space-y-4">
            <h2 className="font-semibold">سجل التواصل ({o.activities.length})</h2>
            {edit && <Collapsible label="تسجيل تواصل أو زيارة"><ActivityForm orgId={o.id} contacts={o.contacts} /></Collapsible>}
            {o.activities.length === 0 ? <p className="text-sm text-neutral-500">لم يُسجّل أي تواصل بعد.</p> : (
              <ol className="space-y-3">
                {o.activities.map((a) => (
                  <li key={a.id} className="rounded-xl bg-neutral-50 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <Badge className="bg-white text-navy-900 ring-neutral-200">{ACTIVITY_KIND_LABELS[a.kind]}</Badge>
                      <span>{formatDateTime(a.date)}</span>
                      {a.contact && <span>· مع {a.contact.name}</span>}
                      <span>· {a.user.name}</span>
                      {edit && (a.userId === user.id || manage) && <ConfirmForm action={deleteActivity} fields={{ id: a.id }} confirm="حذف هذا السجل؟" label="حذف" className="ms-auto text-rose-600 hover:underline" />}
                    </div>
                    <p className="mt-1 whitespace-pre-line">{a.summary}</p>
                    {a.nextAction && (
                      <div className={`mt-2 flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 text-xs ${a.nextDone ? "bg-emerald-50 text-emerald-800" : a.nextDate && a.nextDate < today ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
                        <b>الإجراء التالي:</b> {a.nextAction}{a.nextDate && ` — ${formatDate(a.nextDate)}`}{a.nextDone && " (تم)"}
                        {edit && <ConfirmForm action={toggleNextDone} fields={{ id: a.id }} confirm={a.nextDone ? "إعادة فتح الإجراء؟" : "تأكيد تنفيذ الإجراء؟"} label={a.nextDone ? "إعادة فتح" : "تم التنفيذ"} className="ms-auto font-semibold underline" />}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* الاتفاقيات */}
          <section id="agreements" className="card p-5 space-y-4">
            <h2 className="font-semibold">الاتفاقيات ({o.agreements.length})</h2>
            {edit && <Collapsible label="إضافة اتفاقية أو مذكرة تفاهم"><AgreementForm orgId={o.id} /></Collapsible>}
            {o.agreements.length === 0 ? <p className="text-sm text-neutral-500">لا توجد اتفاقيات.</p> : (
              <ul className="space-y-3">
                {o.agreements.map((a) => {
                  const st = agreementState(a, today);
                  return (
                    <li key={a.id} className="rounded-xl ring-1 ring-neutral-200 p-3 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{a.title}</b>
                        <span className="text-xs text-neutral-500" dir="ltr">{agreementNumber(a.number)}</span>
                        <Badge className="bg-neutral-100 text-neutral-700 ring-neutral-200">{AGREEMENT_KIND_LABELS[a.kind]}</Badge>
                        <Badge className={AGREEMENT_STATE_STYLES[st]}>{AGREEMENT_STATE_LABELS[st]}</Badge>
                      </div>
                      <p className="text-xs text-neutral-600">
                        من {formatDate(a.startDate)} {a.endDate ? `إلى ${formatDate(a.endDate)}` : "— بلا تاريخ انتهاء"}
                        {a.value ? ` · القيمة ${formatSAR(a.value)}` : ""} · التذكير قبل {a.noticeDays} يوماً
                      </p>
                      {a.benefits && <p className="whitespace-pre-line text-neutral-700">{a.benefits}</p>}
                      {a.terminatedAt && <p className="text-xs text-rose-700">أُنهيت في {formatDate(a.terminatedAt)}: {a.terminateReason}</p>}
                      <PrFiles files={a.files} canDelete={edit} back={back} />
                      {edit && (
                        <div className="grid gap-2 md:grid-cols-2">
                          <Collapsible label="تعديل الاتفاقية أو إرفاق ملف"><AgreementForm orgId={o.id} a={a} /></Collapsible>
                          {manage && !a.terminatedAt && (
                            <Collapsible label="إنهاء الاتفاقية">
                              <ActionForm action={terminateAgreement} submitLabel="إنهاء الاتفاقية" confirm="تأكيد إنهاء الاتفاقية؟">
                                <input type="hidden" name="id" value={a.id} />
                                <Field label="سبب الإنهاء"><input name="reason" required className="input" /></Field>
                              </ActionForm>
                            </Collapsible>
                          )}
                        </div>
                      )}
                      {manage && <ConfirmForm action={deleteAgreement} fields={{ id: a.id }} confirm="حذف الاتفاقية ومرفقاتها نهائياً؟ (للإدخال الخاطئ)" label="حذف نهائي" className="text-xs text-rose-600 hover:underline" />}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {/* المسؤولون لدى الجهة */}
          <section className="card p-4 space-y-3">
            <h2 className="font-semibold">المسؤولون لدى الجهة</h2>
            {o.contacts.length === 0 && <p className="text-sm text-neutral-500">لم يُضف أحد بعد.</p>}
            <ul className="space-y-2">
              {o.contacts.map((c) => {
                const wa = whatsappLink(c.phone);
                return (
                  <li key={c.id} className="rounded-xl bg-neutral-50 p-3 text-sm">
                    <b>{c.name}</b>{c.primary && <Badge className="ms-2 bg-gold-100 text-gold-700 ring-gold-300">رئيسي</Badge>}
                    {c.title && <span className="block text-xs text-neutral-500">{c.title}</span>}
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                      {c.phone && <a href={`tel:${c.phone}`} className="link" dir="ltr">{c.phone}</a>}
                      {wa && <a href={wa} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-emerald-700 hover:underline"><MessageCircle size={12} /> واتساب</a>}
                      {c.email && <a href={`mailto:${c.email}`} className="link" dir="ltr">{c.email}</a>}
                    </div>
                    {c.notes && <p className="mt-1 text-xs text-neutral-600">{c.notes}</p>}
                    {edit && (
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer text-neutral-500">تعديل</summary>
                        <div className="mt-2"><ContactForm orgId={o.id} c={c} /></div>
                        <ConfirmForm action={deleteContact} fields={{ id: c.id }} confirm={`حذف ${c.name}؟`} label="حذف المسؤول" className="mt-2 text-rose-600 hover:underline" />
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            {edit && <Collapsible label="إضافة مسؤول"><ContactForm orgId={o.id} /></Collapsible>}
          </section>

          {o.events.length > 0 && (
            <section className="card p-4 space-y-2">
              <h2 className="font-semibold">الفعاليات المرتبطة</h2>
              <ul className="space-y-1.5 text-sm">
                {o.events.map((e) => {
                  const v = eventView(e);
                  return <li key={e.id} className="flex flex-wrap items-center gap-2"><Link href={`/pr/events/${e.id}`} className="link">{e.title}</Link><span className="text-xs text-neutral-500">{formatDate(e.startAt)}</span><Badge className={EVENT_VIEW_STYLES[v]}>{EVENT_VIEW_LABELS[v]}</Badge></li>;
                })}
              </ul>
            </section>
          )}

          {edit && <Collapsible label="تعديل بيانات الجهة"><OrgForm org={o} users={users} entities={entities} /></Collapsible>}
          {deletable && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-neutral-600">حذف الجهة نهائياً</span>
              <ConfirmForm action={deleteOrg} fields={{ id: o.id }} confirm="حذف الجهة مع مسؤوليها وسجل التواصل؟" label="حذف الجهة" />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
