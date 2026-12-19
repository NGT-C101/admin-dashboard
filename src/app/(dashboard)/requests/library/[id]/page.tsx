// دليل خدمة واحدة: كل ما يحتاجه الموظف قبل التقديم في صفحة واحدة
import Link from "next/link";
import { notFound } from "next/navigation";
import { BellRing, ClipboardCheck, ExternalLink, Layers, Plus } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS } from "@/lib/documents";
import { formatDate, formatSAR } from "@/lib/format";
import { GUIDE_MAX, recentChangeSince } from "@/lib/gov-library";
import { DAY_MS } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { doneDays } from "@/lib/tx-insights";
import { servicePath } from "@/lib/tx-path";
import { GOV_NOTE_KIND_LABELS } from "@/lib/tx-workflow";
import ServicePerformance from "@/components/services/ServicePerformance";
import { serviceProfile } from "@/lib/service-insights-server";
import { promoteNote, saveServiceChecklist } from "../../checklist-actions";
import { CHECK_MAX_ITEMS, normItem, notesRate } from "@/lib/service-checklist";
import { addGuideChange, deleteGuideChange, saveServiceGuide } from "../../library-actions";

export const metadata = { title: "دليل الخدمة" };

export default async function ServiceGuidePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const s = await db.serviceType.findUnique({
    where: { id },
    include: {
      govEntity: { select: { name: true } },
      guideChanges: { orderBy: { createdAt: "desc" }, take: 30, include: { createdBy: { select: { name: true } } } },
    },
  });
  if (!s) notFound();
  const edit = can(user, "requests", "EDIT"), manage = can(user, "requests", "MANAGE");
  const vis = visibleTxWhere(user);
  const yearAgo = new Date(Date.now() - 365 * DAY_MS);
  const q90 = new Date(Date.now() - 90 * DAY_MS), q180 = new Date(Date.now() - 180 * DAY_MS);
  const svcTx = { AND: [vis, { serviceTypeId: id }] };
  const [done, openN, notes, nNow, nPrev, tNow, tPrev] = await Promise.all([
    db.transaction.findMany({ where: { AND: [vis, { serviceTypeId: id, stage: { kind: "DONE" } }] }, orderBy: { stageChangedAt: "desc" }, take: 50, select: { createdAt: true, stageChangedAt: true, pausedDays: true } }),
    db.transaction.count({ where: { AND: [vis, { serviceTypeId: id, stage: { kind: "OPEN" } }] } }),
    db.txGovNote.findMany({ where: { createdAt: { gte: yearAgo }, transaction: { AND: [vis, { serviceTypeId: id }] } }, select: { reason: true, kind: true } }),
    db.txGovNote.count({ where: { createdAt: { gte: q90 }, transaction: svcTx } }),
    db.txGovNote.count({ where: { createdAt: { gte: q180, lt: q90 }, transaction: svcTx } }),
    db.transaction.count({ where: { AND: [svcTx, { createdAt: { gte: q90 } }] } }),
    db.transaction.count({ where: { AND: [svcTx, { createdAt: { gte: q180, lt: q90 } }] } }),
  ]);
  const rateNow = notesRate(nNow, tNow), ratePrev = notesRate(nPrev, tPrev);
  const inList = new Set(s.checklist.map(normItem));
  const days = done.map((t) => Math.round(doneDays(t))).sort((a, b) => a - b);
  const median = days.length ? days[Math.floor(days.length / 2)] : null;
  const reasons = new Map<string, { n: number; kind: keyof typeof GOV_NOTE_KIND_LABELS }>();
  for (const n of notes) { const r = n.reason.trim(); const x = reasons.get(r) ?? { n: 0, kind: n.kind }; x.n++; reasons.set(r, x); }
  const topReasons = [...reasons].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const profile = await serviceProfile(user, s);
  const path = servicePath(s);
  const since = recentChangeSince();
  const fresh = s.guideChanges.filter((c) => c.createdAt >= since);

  return (
    <div className="space-y-6">
      <PageHeader
        title={s.name}
        subtitle={<>{s.govEntity?.name ?? "خدمة عامة"}{s.guideUpdatedAt && <> · آخر تحديث للدليل {formatDate(s.guideUpdatedAt)}</>}{!s.active && " · موقوفة"}</>}
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مكتبة الإجراءات", href: "/requests/library" }, { label: s.name }]}
        actions={edit && s.active && <>
          <Link href={`/requests/all/new?serviceId=${s.id}`} prefetch={false} className="btn-primary"><Plus size={16} /> معاملة بهذه الخدمة</Link>
          <Link href={`/requests/batches/new?serviceId=${s.id}`} prefetch={false} className="btn-secondary"><Layers size={16} /> دفعة</Link>
        </>}
      />

      {fresh.length > 0 && (
        <div role="status" className="card border-s-4 border-amber-500 p-4 text-sm">
          <p className="mb-1 flex items-center gap-1.5 font-bold text-amber-800"><BellRing size={16} aria-hidden="true" /> تغيير حديث من الجهة</p>
          <p className="whitespace-pre-line text-neutral-800">{fresh[0].note}</p>
          <p className="mt-1 text-xs text-neutral-500">{fresh[0].effectiveOn ? `يسري من ${formatDate(fresh[0].effectiveOn)} · ` : ""}سجّله {fresh[0].createdBy.name} في {formatDate(fresh[0].createdAt)}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "المدة المعيارية", v: s.slaDays ? `${s.slaDays} يوم` : "—" },
          { label: "المدة الفعلية (الوسيط)", v: median != null ? `${median} يوم` : "—", hint: days.length ? `من آخر ${days.length} معاملة منجزة` : "لا معاملات منجزة بعد" },
          { label: "الرسوم الحكومية المعتادة", v: s.stdGovFees != null ? formatSAR(Number(s.stdGovFees)) : "—" },
          { label: "معاملات جارية الآن", v: String(openN) },
        ].map((k) => (
          <div key={k.label} className="card p-4">
            <div className="stat-value text-xl text-navy-900">{k.v}</div>
            <div className="text-sm font-semibold text-neutral-700">{k.label}</div>
            {k.hint && <div className="text-[11px] text-neutral-500">{k.hint}</div>}
          </div>
        ))}
      </div>

      <ServicePerformance id={s.id} p={profile} slaDays={s.slaDays} stdFee={s.stdFee != null ? Number(s.stdFee) : null} money={edit} manage={manage} />

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-6">
          <section className="card space-y-2 p-5">
            <h2 className="font-display text-base font-bold text-navy-900">الشروط والملاحظات العملية</h2>
            {s.guide ? <p className="whitespace-pre-line text-sm leading-7 text-neutral-800">{s.guide}</p> : <p className="text-sm text-neutral-500">لم يُكتب الدليل بعد{manage ? " — أضفه من «تحديث الدليل» بالأسفل." : "."}</p>}
            {s.officialUrl && <a href={s.officialUrl} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 text-sm"><ExternalLink size={14} aria-hidden="true" /> صفحة الخدمة على موقع الجهة</a>}
            {s.stdFee != null && <p className="text-sm text-neutral-700">أتعاب المكتب المعتادة: <b>{formatSAR(Number(s.stdFee))}</b></p>}
            {(s.stdFee != null || s.stdGovFees != null) && <p className="text-xs text-neutral-500">تُعبّأ هذه المبالغ تلقائياً في المعاملة الجديدة إن تُركت حقولها فارغة.</p>}
          </section>

          <section className="card space-y-2 p-5">
            <h2 className="font-display text-base font-bold text-navy-900">المستندات المطلوبة من العميل</h2>
            {s.requiredDocs.length ? (
              <ul className="list-inside list-disc space-y-1 text-sm text-neutral-800">{s.requiredDocs.map((d) => <li key={d}>{DOC_TYPE_LABELS[d]}</li>)}</ul>
            ) : <p className="text-sm text-neutral-500">لم تُحدَّد مستندات.</p>}
          </section>

          <section className="card space-y-2 p-5">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-navy-900">خطوات العمل</h2>
              {manage && <Link href="/requests/services" prefetch={false} className="link ms-auto text-xs">تعديل المسار والمدة</Link>}
            </div>
            {path.length ? (
              <ol className="space-y-2 text-sm">
                {path.map((p, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">{i + 1}</span>
                    <div><b className="text-neutral-900">{p.t}</b>{p.days ? <span className="text-xs text-neutral-500"> · {p.days} يوم</span> : null}{p.d && <p className="text-neutral-600">{p.d}</p>}</div>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-neutral-500">لا توجد خطوات معرّفة.</p>}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card space-y-3 p-5">
            <h2 className="font-display text-base font-bold text-navy-900">تغييرات الجهة</h2>
            <p className="text-xs text-neutral-500">سجّل أي تغيير تلاحظه عند الجهة (رسوم، مستند جديد، توقف مؤقت…) ليُبلَّغ به فوراً كل المسؤولين عن معاملات جارية لهذه الخدمة.</p>
            {edit && (
              <Collapsible label="تسجيل تغيير جديد" defaultOpen={s.guideChanges.length === 0}>
                <ActionForm action={addGuideChange} submitLabel="تسجيل وإبلاغ المسؤولين">
                  <input type="hidden" name="id" value={s.id} />
                  <FieldGrid>
                    <Field label="التغيير *" wide><textarea name="note" required minLength={5} maxLength={600} rows={3} placeholder="مثال: أصبح مطلوباً إرفاق عقد إيجار موثّق في إيجار" className="input" /></Field>
                    <Field label="يسري من (اختياري)"><DateField name="effectiveOn" /></Field>
                  </FieldGrid>
                </ActionForm>
              </Collapsible>
            )}
            {s.guideChanges.length ? (
              <ul className="divide-y divide-neutral-100 text-sm">
                {s.guideChanges.map((c) => (
                  <li key={c.id} className="py-2">
                    <p className="whitespace-pre-line text-neutral-800">{c.note}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-neutral-500">
                      <span>{formatDate(c.createdAt)} · {c.createdBy.name}</span>
                      {c.effectiveOn && <span>يسري من {formatDate(c.effectiveOn)}</span>}
                      {c.notified > 0 && <span>أُبلغ {c.notified} موظف</span>}
                      {manage && <span className="ms-auto"><ConfirmForm action={deleteGuideChange} fields={{ id: c.id }} confirm="حذف هذا التغيير من السجل؟" label="حذف" className="text-rose-600 hover:underline" /></span>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-neutral-500">لم تُسجَّل تغييرات.</p>}
          </section>

          <section className="card space-y-2 p-5">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-navy-900">أكثر ملاحظات الجهة (آخر 12 شهراً)</h2>
              <Link href="/requests/gov-notes" prefetch={false} className="link ms-auto text-xs">التقرير الكامل</Link>
            </div>
            {topReasons.length ? (
              <ul className="space-y-1.5 text-sm">
                {topReasons.map(([r, x]) => (
                  <li key={r} className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">{GOV_NOTE_KIND_LABELS[x.kind]}</span>
                    <span className="flex-1 text-neutral-800">{r}</span>
                    <b className="tabular-nums text-neutral-600">×{x.n}</b>
                    {manage && (inList.has(normItem(r))
                      ? <span className="shrink-0 text-[11px] text-emerald-700">في القائمة</span>
                      : s.checklist.length < CHECK_MAX_ITEMS && <ConfirmForm action={promoteNote} fields={{ id: s.id, reason: r }} confirm={`إضافة «${r}» لقائمة الفحص قبل التقديم؟`} label="+ أضف للقائمة" className="shrink-0 text-[11px] text-navy-700 hover:underline" />)}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-neutral-500">لا ملاحظات مسجلة على هذه الخدمة.</p>}
          </section>

          <section className="card space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy-900"><ClipboardCheck size={18} aria-hidden="true" /> قائمة الفحص قبل التقديم</h2>
            {s.checklist.length ? (
              <ol className="list-decimal space-y-1 ps-5 text-sm text-neutral-800">
                {s.checklist.map((c) => <li key={c}>{c}</li>)}
              </ol>
            ) : <p className="text-sm text-neutral-500">لا بنود بعد{manage ? " — أضفها من ملاحظات الجهة المتكررة أعلاه أو من «تعديل القائمة»." : "."}</p>}
            <p className="text-xs text-neutral-600">
              ملاحظات الجهة لكل 10 معاملات: آخر 90 يوماً <b className="tabular-nums">{rateNow ?? "—"}</b> · الـ90 يوماً السابقة <b className="tabular-nums">{ratePrev ?? "—"}</b>
              {rateNow != null && ratePrev != null && rateNow !== ratePrev && (
                <span className={rateNow < ratePrev ? "text-emerald-700" : "text-rose-700"}> ({rateNow < ratePrev ? "تحسّن" : "زيادة"})</span>
              )}
            </p>
            {manage && (
              <Collapsible label="تعديل القائمة">
                <ActionForm action={saveServiceChecklist} submitLabel="حفظ القائمة">
                  <input type="hidden" name="id" value={s.id} />
                  <Field label={`بند في كل سطر (حتى ${CHECK_MAX_ITEMS} بنداً)`} wide>
                    <textarea name="items" rows={6} defaultValue={s.checklist.join("\n")} placeholder={"مثال:\nالتأكد من سريان السجل التجاري\nمطابقة الاسم في العقد مع الهوية"} className="input" />
                  </Field>
                </ActionForm>
              </Collapsible>
            )}
          </section>

          {manage && (
            <Collapsible label="تحديث الدليل">
              <ActionForm action={saveServiceGuide} submitLabel="حفظ الدليل">
                <input type="hidden" name="id" value={s.id} />
                <FieldGrid>
                  <Field label="الشروط والملاحظات العملية" wide>
                    <textarea name="guide" rows={8} maxLength={GUIDE_MAX} defaultValue={s.guide ?? ""} placeholder={"مثال:\n- يشترط أن تكون المنشأة في النطاق الأخضر\n- الحجز من البوابة يُفضّل صباحاً"} className="input" />
                  </Field>
                  <Field label="رابط الخدمة على موقع الجهة"><input name="officialUrl" type="url" dir="ltr" defaultValue={s.officialUrl ?? ""} placeholder="https://" className="input" /></Field>
                  <Field label="أتعاب المكتب المعتادة (ريال)"><input name="stdFee" inputMode="decimal" dir="ltr" defaultValue={s.stdFee?.toString() ?? ""} className="input" /></Field>
                  <Field label="الرسوم الحكومية المعتادة (ريال)"><input name="stdGovFees" inputMode="decimal" dir="ltr" defaultValue={s.stdGovFees?.toString() ?? ""} className="input" /></Field>
                </FieldGrid>
              </ActionForm>
            </Collapsible>
          )}
        </div>
      </div>
    </div>
  );
}
