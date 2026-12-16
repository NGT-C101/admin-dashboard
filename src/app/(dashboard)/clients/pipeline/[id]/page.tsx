import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, FilePlus2, FileSignature, MessageSquarePlus, Plus, RotateCcw, Trophy } from "lucide-react";
import DealFields from "@/components/clients/DealFields";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { dealOptions } from "@/lib/client-ops";
import { clientCode } from "@/lib/crm";
import { db } from "@/lib/db";
import { DEAL_STAGE_LABELS, DEAL_STAGE_STYLES, LOST_REASONS, OPEN_STAGES, STAGE_ACCENT, STAGE_PROBABILITY, dealCode, isOpen } from "@/lib/deals";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { deleteDeal, moveDeal, stepDeal, updateDeal } from "../../deal-actions";

export default async function DealPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lose?: string; won?: string }> }) {
  const user = await requireSection("clients");
  const { id } = await params;
  const sp = await searchParams;
  const deal = await db.deal.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, number: true, name: true, status: true, phone: true, companies: { select: { id: true }, take: 1 } } },
      owner: { select: { name: true } }, createdBy: { select: { name: true } }, serviceType: { select: { id: true, name: true } },
      quote: { select: { id: true, number: true, status: true, total: true } }, transaction: { select: { id: true, number: true, title: true } },
      history: { include: { by: { select: { name: true } } }, orderBy: { at: "desc" } },
      campaign: { select: { id: true, name: true } }, event: { select: { id: true, title: true } },
    },
  });
  if (!deal) notFound();
  const edit = can(user, "clients", "EDIT");
  const open = isOpen(deal.stage);
  const today = riyadhToday();
  const idx = OPEN_STAGES.indexOf(deal.stage as (typeof OPEN_STAGES)[number]);
  const opts = edit ? await dealOptions(false) : null;
  const quoteHref = `/requests/quotes/new?clientId=${deal.clientId}&dealId=${deal.id}`;
  const txHref = `/requests/all/new?${new URLSearchParams({ clientId: deal.clientId, dealId: deal.id, title: deal.title, ...(deal.serviceTypeId ? { serviceId: deal.serviceTypeId } : {}), ...(deal.notes ? { description: deal.notes } : {}) })}`;

  return (
    <div className="space-y-6">
      <PageHeader title={deal.title} crumbs={[{ label: "مسار المبيعات", href: "/clients/pipeline" }, { label: dealCode(deal.number) }]} />

      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="rounded-lg bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-600">{dealCode(deal.number)}</span>
          <Badge className={DEAL_STAGE_STYLES[deal.stage]}>{DEAL_STAGE_LABELS[deal.stage]}</Badge>
          {open && <span className="text-xs text-neutral-500">احتمال الكسب {Math.round(STAGE_PROBABILITY[deal.stage] * 100)}%</span>}
          {deal.client.status === "LEAD" && <Badge className="bg-sky-50 text-sky-700 ring-sky-200">عميل محتمل</Badge>}
        </div>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {([
            ["العميل", <Link key="c" href={`/clients/directory/${deal.client.id}`} className="link">{deal.client.name} <span dir="ltr" className="text-xs text-neutral-400">{clientCode(deal.client.number)}</span></Link>],
            ["القيمة المتوقعة", deal.value == null ? null : formatSAR(deal.value)],
            ["الإغلاق المتوقع", deal.expectedClose && <span className={open && deal.expectedClose < today ? "text-rose-600" : ""}>{formatDate(deal.expectedClose)}</span>],
            ["المسؤول", deal.owner?.name],
            ["الخدمة", deal.serviceType?.name],
            ["المصدر", ((xs: React.ReactNode[]) => (xs.length ? xs : null))([deal.source,
              deal.campaign && <Link key="cm" href={`/pr/campaigns/${deal.campaign.id}`} className="link">حملة: {deal.campaign.name}</Link>,
              deal.event && <Link key="ev" href={`/pr/events/${deal.event.id}`} className="link">فعالية: {deal.event.title}</Link>,
            ].filter(Boolean).flatMap((x, i) => (i ? [" · ", x] : [x])))],
            ["الخطوة التالية", deal.nextStep && <span className={open && deal.nextStepAt && deal.nextStepAt < today ? "text-rose-600 font-semibold" : ""}>{deal.nextStep}{deal.nextStepAt && ` · ${formatDate(deal.nextStepAt)}`}</span>],
            ["أُنشئت", `${formatDate(deal.createdAt)} · ${deal.createdBy.name}`],
          ] as [string, React.ReactNode][]).map(([l, v]) => <div key={l}><dt className="text-xs text-neutral-500">{l}</dt><dd className="font-medium">{v || "—"}</dd></div>)}
        </dl>
        {deal.notes && <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600">{deal.notes}</p>}
        {deal.stage === "LOST" && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">سبب الخسارة: {deal.lostReason ?? "—"}</p>}
      </section>

      {/* مراحل الصفقة */}
      <section className="card p-4">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[...OPEN_STAGES, "WON" as const].map((s, i) => {
            const done = deal.stage === "WON" || (idx >= 0 && i < idx);
            const cur = deal.stage === s;
            const canStep = edit && open && !cur && s !== "WON";
            const body = (
              <span className={`flex w-full items-center gap-2 rounded-xl border p-2.5 text-sm ${cur ? "font-semibold" : ""} ${canStep ? "hover:bg-neutral-50" : ""}`}
                style={{ borderColor: cur || done ? STAGE_ACCENT[s] : undefined, background: cur ? `${STAGE_ACCENT[s]}1A` : undefined }}>
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-xs text-white" style={{ background: cur || done ? STAGE_ACCENT[s] : "#a8a29e" }}>{done ? <Check size={14} /> : i + 1}</span>
                {DEAL_STAGE_LABELS[s]}
              </span>
            );
            return <li key={s}>{canStep ? <form action={stepDeal}><input type="hidden" name="id" value={deal.id} /><input type="hidden" name="to" value={s} /><button className="w-full text-start" title={`نقل إلى «${DEAL_STAGE_LABELS[s]}»`}>{body}</button></form> : body}</li>;
          })}
        </ol>
      </section>

      {edit && open && (
        <div className="grid gap-3 md:grid-cols-2">
          <section className="card space-y-2 p-4">
            <h2 className="flex items-center gap-2 font-semibold text-emerald-700"><Trophy size={18} /> كسب الصفقة</h2>
            <p className="text-xs text-neutral-500">يُفعَّل العميل تلقائياً إن كان محتملاً، ثم يمكنك فتح المعاملة أو إصدار عرض السعر.</p>
            <ActionForm action={moveDeal} submitLabel="تسجيل الكسب" tone="success" confirm="تأكيد كسب الصفقة؟">
              <input type="hidden" name="id" value={deal.id} /><input type="hidden" name="to" value="WON" />
            </ActionForm>
          </section>
          <Collapsible label="تسجيل خسارة الصفقة" defaultOpen={sp.lose === "1"}>
            <ActionForm action={moveDeal} submitLabel="تسجيل الخسارة" tone="danger">
              <input type="hidden" name="id" value={deal.id} /><input type="hidden" name="to" value="LOST" />
              <FieldGrid>
                <Field label="السبب"><select name="lostReason" required className="input" defaultValue=""><option value="" disabled>اختر السبب</option>{LOST_REASONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
                <Field label="تفاصيل"><input name="lostDetail" className="input" placeholder="مثال: اختار مكتباً آخر بسعر أقل" /></Field>
              </FieldGrid>
            </ActionForm>
          </Collapsible>
        </div>
      )}

      {/* بعد الكسب أو قبله: الربط بالعرض والمعاملة */}
      <section className={`card space-y-3 p-4 ${sp.won === "1" || deal.stage === "WON" ? "ring-2 ring-emerald-400/50" : ""}`}>
        <h2 className="font-semibold">{deal.stage === "WON" ? "🎉 الصفقة مكسوبة — الخطوات التالية" : "عرض السعر والمعاملة"}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {deal.quote ? <Link href={`/requests/quotes/${deal.quote.id}`} className="btn-secondary !py-1.5"><FilePlus2 size={16} /> عرض السعر QT-{String(deal.quote.number).padStart(4, "0")} · {formatSAR(deal.quote.total)}</Link>
            : can(user, "requests", "EDIT") && deal.stage !== "LOST" && <Link href={quoteHref} className="btn-secondary !py-1.5"><FilePlus2 size={16} /> إصدار عرض سعر</Link>}
          {deal.transaction ? <Link href={`/requests/all/${deal.transaction.id}`} className="btn-secondary !py-1.5">المعاملة {txNumber(deal.transaction.number)}</Link>
            : can(user, "requests", "EDIT") && deal.stage === "WON" && (deal.client.companies.length
              ? <Link href={txHref} className="btn-primary !py-1.5"><Plus size={16} /> فتح المعاملة</Link>
              : <span className="text-xs text-amber-600">لفتح معاملة، سجّل شركة للعميل أولاً من <Link href={`/clients/directory/${deal.client.id}?tab=companies`} className="link">ملفه</Link>.</span>)}
          {deal.stage === "WON" && edit && <Link href={`/clients/contracts/new?clientId=${deal.clientId}`} className="btn-secondary !py-1.5"><FileSignature size={16} /> إنشاء عقد</Link>}
          <Link href={`/clients/directory/${deal.client.id}?tab=communications`} className="btn-secondary !py-1.5"><MessageSquarePlus size={16} /> تسجيل تواصل مع العميل</Link>
        </div>
      </section>

      {edit && !open && (
        <form action={stepDeal}><input type="hidden" name="id" value={deal.id} /><input type="hidden" name="to" value="NEGOTIATION" />
          <button className="btn-secondary !py-1.5"><RotateCcw size={16} /> إعادة فتح الصفقة</button>
        </form>
      )}

      {edit && opts && (
        <Collapsible label="تعديل الصفقة">
          <ActionForm action={updateDeal} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
            <input type="hidden" name="id" value={deal.id} />
            <DealFields deal={deal} opts={opts} me={user.id} />
          </ActionForm>
        </Collapsible>
      )}

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">سجل المراحل</h2>
        <ol className="space-y-2 text-sm">
          {deal.history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: STAGE_ACCENT[h.to] }} />
              {h.from ? <>من <b>{DEAL_STAGE_LABELS[h.from]}</b> إلى <b>{DEAL_STAGE_LABELS[h.to]}</b></> : <>أُنشئت في <b>{DEAL_STAGE_LABELS[h.to]}</b></>}
              <span className="text-xs text-neutral-500">· {h.by?.name ?? "—"} · {formatDateTime(h.at)}</span>
            </li>
          ))}
        </ol>
      </section>

      {can(user, "clients", "MANAGE") && (
        <div className="flex justify-end"><ConfirmForm action={deleteDeal} fields={{ id: deal.id }} confirm="حذف الصفقة نهائياً؟" label="حذف الصفقة" /></div>
      )}
    </div>
  );
}
