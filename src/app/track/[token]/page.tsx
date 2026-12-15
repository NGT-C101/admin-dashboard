// صفحة عامة: «تابع معاملتك» — تعرض للعميل المرحلة والتعليقات الخارجية والتسليمات فقط (بدون تسجيل دخول)
import Image from "next/image";
import { CheckCircle2, CircleDot, FileSignature, PackageCheck, XCircle } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { validTrackToken } from "@/lib/track";
import { durationStats, expectedFinish, statsFor } from "@/lib/tx-insights";
import ActionForm from "@/components/ui/ActionForm";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { validDocTypesByCompany } from "@/lib/client-service";
import { clientDecideApproval, clientUpload } from "../actions";

export const metadata = { title: "تابع معاملتك", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tx = validTrackToken(token) ? await db.transaction.findUnique({
    where: { trackToken: token },
    select: {
      number: true, title: true, createdAt: true, dueDate: true, pausedDays: true, serviceTypeId: true, govEntityId: true,
      company: { select: { id: true, name: true } }, govEntity: { select: { name: true } },
      serviceType: { select: { requiredDocs: true } }, waitingSince: true, waitingReason: true,
      stage: { select: { id: true, name: true, kind: true, order: true, readyForDelivery: true } },
      events: { where: { external: true, note: { not: null } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, note: true, createdAt: true } },
      approvals: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, title: true, details: true, amount: true, status: true, clientName: true, decidedAt: true } },
      deliveries: { orderBy: { deliveredAt: "desc" }, select: { id: true, deliveredAt: true, recipientName: true, items: true } },
    },
  }) : null;
  const stages = tx ? await db.stage.findMany({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" }, select: { id: true, name: true, order: true } }) : [];
  const done = tx?.stage.kind === "DONE", cancelled = tx?.stage.kind === "CANCELLED";
  const idx = tx ? stages.findIndex((s) => s.id === tx.stage.id) : -1;
  const steps = [...stages.map((s) => s.name), "مكتملة"];
  const current = done ? steps.length - 1 : idx;
  // بلا موعد مستهدف: تقدير من المعاملات المماثلة المنجزة (لا يُعرض إن كان التقدير قد مضى)
  const est = tx && !tx.dueDate && !done && !cancelled ? expectedFinish(tx, statsFor(await durationStats(db, [tx.serviceTypeId]), tx)) : null;
  const late = tx?.dueDate && !done && !cancelled && !tx.waitingSince && tx.dueDate < new Date();
  // المستندات المطلوبة للخدمة غير المتوفرة (أو المنتهية) لدى الشركة
  const have = tx?.serviceType?.requiredDocs.length ? new Set((await validDocTypesByCompany([tx.company.id]))[tx.company.id] ?? []) : new Set();
  const missing = tx?.serviceType?.requiredDocs.filter((d) => !have.has(d)) ?? [];
  const types = docTypesFor("company");

  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d1a3d] px-5 py-4 text-[#e7cf95]">
          <div><b className="font-display text-lg">تابع معاملتك</b><p className="text-xs text-white/80">{BRAND.company}</p></div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {!tx ? (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>
        ) : (
          <div className="space-y-6 p-5 sm:p-6">
            <div>
              <p className="text-xs text-neutral-500"><bdi dir="ltr">{txNumber(tx.number)}</bdi> · {tx.company.name}</p>
              <h1 className="text-xl font-bold">{tx.title}</h1>
              <p className="mt-1 text-xs text-neutral-500">
                بدأت في {formatDate(tx.createdAt)}{tx.govEntity && ` · ${tx.govEntity.name}`}
                {tx.dueDate && !done && !cancelled && <> · الموعد المتوقع {formatDate(tx.dueDate)}</>}
                {est && est.date >= new Date() && <> · الإنجاز المتوقع تقريباً {formatDate(est.date)}</>}
              </p>
            </div>

            <div className={`rounded-2xl p-4 text-center ${cancelled ? "bg-rose-50 text-rose-800" : done ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
              <div className="text-xs">الحالة الحالية</div>
              <div className="text-lg font-bold">{cancelled ? "ملغاة" : done ? "مكتملة ✅" : tx.stage.readyForDelivery ? "جاهزة للتسليم" : tx.stage.name}</div>
              {late && <div className="mt-1 text-xs">نعمل على إنجازها في أقرب وقت، وسنوافيكم بالمستجدات.</div>}
            </div>

            {!cancelled && (
              <ol className="space-y-2">
                {steps.map((s, i) => {
                  const st = i < current ? "done" : i === current ? "now" : "next";
                  return (
                    <li key={s + i} className={`flex items-center gap-3 text-sm ${st === "next" ? "text-neutral-400" : ""}`}>
                      {st === "done" ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : st === "now" ? <CircleDot size={20} className="shrink-0 text-amber-600" /> : <span className="size-5 shrink-0 rounded-full border-2 border-neutral-300" />}
                      <span className={st === "now" ? "font-bold" : ""}>{s}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {tx.approvals.length > 0 && (
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 font-semibold"><FileSignature size={18} /> طلبات الموافقة</h2>
                {tx.approvals.map((a) => a.status === "PENDING" && !done && !cancelled ? (
                  <div key={a.id} className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-4">
                    <div>
                      <p className="font-bold">{a.title}</p>
                      {a.amount != null && <p className="mt-1 text-lg font-extrabold text-[#0d1a3d]">{formatSAR(a.amount)}</p>}
                      {a.details && <p className="mt-1 whitespace-pre-line text-sm text-neutral-700">{a.details}</p>}
                    </div>
                    <ActionForm action={clientDecideApproval} submitLabel="إرسال القرار" className="space-y-2">
                      <input type="hidden" name="token" value={token} />
                      <input type="hidden" name="approvalId" value={a.id} />
                      <div className="flex flex-wrap gap-4 text-sm">
                        <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="approve" defaultChecked className="size-4 accent-emerald-600" /> أوافق</label>
                        <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="reject" className="size-4 accent-rose-600" /> لا أوافق</label>
                      </div>
                      <input name="clientName" required minLength={3} maxLength={100} placeholder="الاسم الكامل لمتخذ القرار" className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label="الاسم الكامل" />
                      <textarea name="clientNote" rows={2} maxLength={500} placeholder="ملاحظات (مطلوبة عند عدم الموافقة)" className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label="ملاحظات القرار" />
                      <label className="flex items-start gap-2 text-xs text-neutral-700">
                        <input type="checkbox" name="agree" className="mt-0.5 size-4 accent-emerald-600" />
                        أُقر بأنني مخوّل باتخاذ هذا القرار نيابةً عن المنشأة، وأن موافقتي الإلكترونية هذه مُلزِمة وتُسجَّل بتاريخها ووقتها.
                      </label>
                    </ActionForm>
                  </div>
                ) : (
                  <div key={a.id} className={`flex items-start gap-2 rounded-xl p-3 text-sm ${a.status === "APPROVED" ? "bg-emerald-50 text-emerald-900" : a.status === "REJECTED" ? "bg-rose-50 text-rose-900" : "bg-neutral-50 text-neutral-600"}`}>
                    {a.status === "APPROVED" ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : a.status === "REJECTED" ? <XCircle size={18} className="mt-0.5 shrink-0" /> : <CircleDot size={18} className="mt-0.5 shrink-0" />}
                    <div>
                      <b>{a.title}</b>{a.amount != null && ` — ${formatSAR(a.amount)}`}
                      <p className="text-xs">{a.status === "APPROVED" ? "وافق عليها" : a.status === "REJECTED" ? "لم يوافق عليها" : "بانتظار القرار"}{a.clientName && ` ${a.clientName}`}{a.decidedAt && ` في ${formatDateTime(a.decidedAt)}`}</p>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {!done && !cancelled && (
              <section className="space-y-3 rounded-2xl border border-neutral-200 p-4">
                <h2 className="font-semibold">إرسال مستند لفريقنا</h2>
                {tx.waitingSince && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">المعاملة متوقفة بانتظاركم{tx.waitingReason && `: ${tx.waitingReason}`}.</p>}
                {missing.length > 0 && (
                  <p className="text-sm">مستندات مطلوبة لم تصلنا بعد: <b>{missing.map((d) => DOC_TYPE_LABELS[d]).join("، ")}</b></p>
                )}
                <ActionForm action={clientUpload} submitLabel="إرسال المستند" className="space-y-2">
                  <input type="hidden" name="token" value={token} />
                  <select name="docType" defaultValue={missing[0] ?? "OTHER"} className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label="نوع المستند">
                    {types.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}
                  </select>
                  <input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[#0d1a3d] file:px-3 file:py-2 file:text-white" aria-label="الملف" />
                  <input name="note" maxLength={300} placeholder="ملاحظة (اختياري)" className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label="ملاحظة" />
                  <p className="text-[11px] text-neutral-500">PDF أو صورة، حتى 10 ميجابايت.</p>
                </ActionForm>
              </section>
            )}

            {tx.deliveries.length > 0 && (
              <section className="space-y-2">
                <h2 className="font-semibold">التسليم</h2>
                {tx.deliveries.map((d) => (
                  <div key={d.id} className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                    <PackageCheck size={18} className="mt-0.5 shrink-0" />
                    <div>سُلّمت المخرجات إلى {d.recipientName} في {formatDateTime(d.deliveredAt)}{d.items && <p className="mt-1 whitespace-pre-line text-xs">{d.items}</p>}</div>
                  </div>
                ))}
              </section>
            )}

            <section className="space-y-2">
              <h2 className="font-semibold">آخر المستجدات</h2>
              {tx.events.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مستجدات بعد، وسنوافيكم بها هنا.</p> : (
                <ul className="space-y-2">
                  {tx.events.map((e) => (
                    <li key={e.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
                      <div className="text-[11px] text-neutral-500">{formatDateTime(e.createdAt)}</div>
                      <p className="whitespace-pre-line">{e.note}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan} · هذه الصفحة خاصة بكم، يرجى عدم مشاركة رابطها</p>
      </div>
    </main>
  );
}
