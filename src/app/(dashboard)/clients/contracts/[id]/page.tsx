import Link from "next/link";
import { applyTemplate, saveContractText, saveContractVars, toggleApproveContract } from "../../contract-text-actions";
import { type ContractContent, type ContractVars, DEFAULT_VARS } from "@/lib/contract-doc";
import { getCompanyProfile } from "@/lib/company";
import { Field, FieldGrid } from "@/components/ui/Field";
import ContractDocument, { contractValues } from "@/components/contracts/ContractDocument";
import ContentFields from "@/components/contracts/ContentFields";
import { notFound } from "next/navigation";
import { Ban, FileCheck2, Printer, RefreshCw, RotateCcw } from "lucide-react";
import { contractNumber } from "@/components/ContractsTable";
import DocumentsSection from "@/components/DocumentsSection";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { CONTRACT_STATE_LABELS, CONTRACT_STATE_STYLES, CONTRACT_TYPE_LABELS, contractState, daysText, daysUntil } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { renewContract, toggleCancelContract, updateContract } from "../../contract-actions";
import ContractFields, { loadContractClients } from "../fields";
import PackageMeter from "@/components/clients/PackageMeter";
import { packageUsage } from "@/lib/client-service";
import { renewContractQuote } from "../../renewal-actions";
import SignatureRecord from "@/components/portal/SignatureRecord";
import { contractHash } from "@/lib/portal-sign";
import { cancelContractSign, requestContractSign } from "../../contract-sign-actions";
import { QUOTE_STATUS_LABELS, QUOTE_STATUS_STYLES, quoteNumber, quoteView } from "@/lib/quotes";

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("clients");
  const { id } = await params;
  const c = await db.contract.findUnique({
    where: { id },
    include: {
      client: true, company: true, createdBy: { select: { name: true } },
      renewalQuotes: { orderBy: { createdAt: "desc" }, select: { id: true, number: true, status: true, validUntil: true, total: true, createdAt: true } },
      documents: { orderBy: { createdAt: "desc" }, include: { uploadedBy: { select: { name: true } } } },
      signatures: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!c) notFound();
  const [clients, templates, profile, usage] = await Promise.all([
    loadContractClients(db, c.clientId),
    db.contractTemplate.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, services: true } }),
    getCompanyProfile(),
    packageUsage({ id }),
  ]);
  const canEdit = can(user, "clients", "EDIT");
  const content = c.content as ContractContent | null;
  const vars = { ...DEFAULT_VARS, ...((c.vars ?? {}) as ContractVars) };
  const tplServices = templates.find((t) => t.id === c.templateId)?.services ?? [];
  const extraServices = (vars.services ?? []).filter((s) => !tplServices.includes(s));
  const st = contractState(c);
  const left = c.endDate ? daysUntil(c.endDate) : null;
  const hash = contractHash(c);
  const lastSigned = c.signatures.find((x) => x.decision === "SIGNED");
  const changedAfterSign = !!(c.clientSignedAt && lastSigned && lastSigned.docHash !== hash);

  const info: [string, React.ReactNode][] = [
    ["العميل", <Link key="c" href={`/clients/directory/${c.client.id}`} className="link">{c.client.name}</Link>],
    ["الشركة", c.company ? <Link key="co" href={`/clients/companies/${c.company.id}`} className="link">{c.company.name}</Link> : "جميع شركات العميل"],
    ["النوع", CONTRACT_TYPE_LABELS[c.type] + (c.autoRenew ? " · تجديد تلقائي" : "")],
    ["القيمة", formatSAR(c.value) + (c.type === "MONTHLY" && c.value ? " / شهر" : "")],
    ...(c.monthlyQuota && c.type === "MONTHLY" ? [["المعاملات المشمولة", `${c.monthlyQuota} معاملة شهرياً`] as [string, React.ReactNode]] : []),
    ["البداية", formatDate(c.startDate)],
    ["النهاية", c.endDate ? `${formatDate(c.endDate)}${left !== null && left >= 0 && !c.cancelledAt ? ` (متبقٍ ${daysText(left)})` : ""}` : "مفتوح"],
    ["أنشأه", `${c.createdBy.name} — ${formatDate(c.createdAt)}`],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.title}
        crumbs={[{ label: "العقود والاتفاقيات", href: "/clients/contracts" }, { label: contractNumber(c.number) }]}
        actions={<Badge className={CONTRACT_STATE_STYLES[st]}>{CONTRACT_STATE_LABELS[st]}</Badge>}
      />
      <div className="card p-5 space-y-4">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {info.map(([l, v]) => <div key={l}><dt className="text-xs text-neutral-500">{l}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
        {usage[0] && <div className="border-t border-neutral-100 pt-4"><PackageMeter u={usage[0]} /></div>}
        {c.terms && <p className="text-sm text-neutral-700 whitespace-pre-line border-t border-neutral-100 pt-4">{c.terms}</p>}
        {can(user, "clients", "MANAGE") && (
          <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
            {c.endDate && !c.cancelledAt && (
              <form action={renewContract}>
                <input type="hidden" name="id" value={c.id} />
                <button className="btn-secondary"><RefreshCw size={15} /> تجديد {c.type === "MONTHLY" ? "شهر" : "سنة"}</button>
              </form>
            )}
            <form action={toggleCancelContract}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn-secondary">{c.cancelledAt ? <><RotateCcw size={15} /> إعادة تفعيل</> : <><Ban size={15} /> إلغاء العقد</>}</button>
            </form>
          </div>
        )}
      </div>
      {(c.renewalQuotes.length > 0 || (can(user, "requests", "EDIT") && !c.cancelledAt && c.type !== "ONE_TIME")) && (
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">عروض التجديد</h2>
          {c.renewalQuotes.length > 0 ? (
            <ul className="divide-y divide-neutral-100 text-sm">
              {c.renewalQuotes.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Link href={`/requests/quotes/${q.id}`} className="link" dir="ltr">{quoteNumber(q.number)}</Link>
                  <Badge className={QUOTE_STATUS_STYLES[quoteView(q)]}>{QUOTE_STATUS_LABELS[quoteView(q)]}</Badge>
                  <span className="text-neutral-600">{formatSAR(q.total)}</span>
                  <span className="ms-auto text-xs text-neutral-500">{formatDate(q.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutral-500">يُجهَّز عرض التجديد تلقائياً كمسودة قبل انتهاء العقد بـ 30 يوماً، ويمكنك إنشاؤه الآن. عند قبول العرض يُمدَّد العقد سنة وتُحدَّث قيمته.</p>}
          {can(user, "requests", "EDIT") && !c.cancelledAt && (
            <form action={renewContractQuote} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={c.id} />
              <label className="space-y-1 text-sm"><span className="block text-xs text-neutral-500">نسبة الزيادة على السعر الحالي %</span>
                <input name="pct" inputMode="decimal" dir="ltr" defaultValue="0" className="input w-32" /></label>
              <button className="btn-secondary">إنشاء عرض تجديد</button>
            </form>
          )}
        </div>
      )}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-white">نص العقد</h2>
          {content && (
            <div className="flex flex-wrap items-center gap-2">
              {c.approvedAt ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">معتمد {formatDate(c.approvedAt)}</Badge> : <Badge className="bg-amber-50 text-amber-800 ring-amber-200">مسودة</Badge>}
              {canEdit && <Link href={`/clients/contracts/${c.id}/print`} className="btn-secondary !py-1.5"><Printer size={15} /> طباعة / PDF</Link>}
              {can(user, "clients", "MANAGE") && (
                <form action={toggleApproveContract}><input type="hidden" name="id" value={c.id} />
                  <button className={c.approvedAt ? "btn-secondary !py-1.5" : "btn-success !py-1.5"}>{c.approvedAt ? "إلغاء الاعتماد للتعديل" : <><FileCheck2 size={15} /> اعتماد العقد</>}</button>
                </form>
              )}
            </div>
          )}
        </div>
        {!content ? (
          canEdit && templates.length > 0 ? (
            <div className="card p-5">
              <ActionForm action={applyTemplate} submitLabel="إنشاء نص العقد" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={c.id} />
                <Field label="صيغة العقد"><select name="templateId" className="input">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
              </ActionForm>
            </div>
          ) : <p className="text-sm text-navy-100">لا يوجد نص لهذا العقد.</p>
        ) : (
          <>
            {canEdit && !c.approvedAt && (
              <div className="grid gap-3 lg:grid-cols-2">
                <Collapsible label="بيانات العقد: الممثل، المهل، الخدمات">
                  <ActionForm action={saveContractVars} submitLabel="حفظ البيانات" resetOnSuccess={false}>
                    <input type="hidden" name="id" value={c.id} />
                    <FieldGrid>
                      <Field label="ممثل الطرف الثاني"><input name="repName" defaultValue={vars.repName ?? c.client.name} className="input" /></Field>
                      <Field label="رقم الهوية / الإقامة"><input name="repId" inputMode="numeric" dir="ltr" maxLength={10} defaultValue={vars.repId ?? c.client.nationalId ?? ""} className="input" /></Field>
                      <Field label="صفته"><input name="repTitle" defaultValue={vars.repTitle} className="input" /></Field>
                      <Field label="جواله"><input name="phone" dir="ltr" defaultValue={vars.phone ?? c.client.phone ?? ""} className="input" /></Field>
                      <Field label="مهلة السداد (أيام من أول الشهر)"><input name="payDays" type="number" min={1} max={30} defaultValue={vars.payDays} className="input" /></Field>
                      <Field label="إشعار عدم التجديد (يوماً)"><input name="renewNoticeDays" type="number" min={0} defaultValue={vars.renewNoticeDays} className="input" /></Field>
                      <Field label="إشعار الفسخ (يوماً)"><input name="cancelNoticeDays" type="number" min={0} defaultValue={vars.cancelNoticeDays} className="input" /></Field>
                    </FieldGrid>
                    {tplServices.length > 0 && (
                      <fieldset className="space-y-1">
                        <legend className="mb-1 text-sm text-neutral-600">الخدمات المشمولة (البند الثاني)</legend>
                        {tplServices.map((s) => (
                          <label key={s} className="flex items-start gap-2 text-sm"><input type="checkbox" name="services" value={s} defaultChecked={(vars.services ?? []).includes(s)} className="mt-1.5 size-4 accent-emerald-600" /> {s}</label>
                        ))}
                      </fieldset>
                    )}
                    <Field label="خدمات إضافية لهذا العميل (خدمة في كل سطر)"><textarea name="extraServices" rows={3} defaultValue={extraServices.join("\n")} className="input" /></Field>
                    <p className="text-xs text-neutral-500">القيمة والمدة تؤخذ من بيانات العقد أعلاه (القيمة، البداية والنهاية).</p>
                  </ActionForm>
                </Collapsible>
                <Collapsible label="تعديل نص العقد لهذا العميل">
                  <ActionForm action={saveContractText} submitLabel="حفظ النص" resetOnSuccess={false}>
                    <input type="hidden" name="id" value={c.id} />
                    <ContentFields content={content} />
                  </ActionForm>
                  {c.templateId && (
                    <ActionForm action={applyTemplate} submitLabel="إعادة النص من الصيغة الأصلية" confirm="سيُستبدل نص هذا العقد بنص الصيغة الأصلية وتضيع تعديلاته. متابعة؟" className="mt-4 border-t border-neutral-100 pt-4">
                      <input type="hidden" name="id" value={c.id} /><input type="hidden" name="templateId" value={c.templateId} />
                    </ActionForm>
                  )}
                </Collapsible>
              </div>
            )}
            <div className="card mx-auto max-w-3xl p-8"><ContractDocument c={c} profile={profile} values={contractValues(c, profile)} /></div>
          </>
        )}
      </section>

      {can(user, "clients", "EDIT") && <Collapsible label="تعديل العقد">
        <ActionForm action={updateContract} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
          <ContractFields contract={c} clients={clients} />
        </ActionForm>
      </Collapsible>}
      {content && (
        <section className="card space-y-3 p-5" aria-labelledby="sign-h">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="sign-h" className="font-semibold">توقيع العميل الإلكتروني</h2>
            {c.clientSignedAt ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">وقّعه العميل {formatDate(c.clientSignedAt)}</Badge>
              : c.signRequestedAt ? <Badge className="bg-amber-50 text-amber-800 ring-amber-200">بانتظار توقيع العميل منذ {formatDate(c.signRequestedAt)}</Badge>
              : <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">لم يُطلب</Badge>}
          </div>
          {c.signatures.map((x) => (
            <SignatureRecord key={x.id} s={x} staff when={formatDateTime(x.createdAt)} changed={x.id === lastSigned?.id && changedAfterSign}
              l={{ signedBy: (n, d) => `وقّعه ${n} من البوابة في ${d}`, declinedBy: (n, d) => `اعتذر ${n} عن التوقيع في ${d}`, ref: "بصمة النص" }} />
          ))}
          {canEdit && !c.cancelledAt && (!c.clientSignedAt || changedAfterSign) && (
            <div className="flex flex-wrap items-center gap-2">
              {c.signRequestedAt && !c.clientSignedAt ? (
                <form action={cancelContractSign}><input type="hidden" name="id" value={c.id} /><button className="btn-secondary !py-1.5">سحب طلب التوقيع</button></form>
              ) : (
                <ActionForm action={requestContractSign} submitLabel={changedAfterSign ? "طلب توقيع النص المعدَّل" : "إرسال للعميل للتوقيع عبر البوابة"} resetOnSuccess={false}>
                  <input type="hidden" name="id" value={c.id} />
                  <p className="text-xs text-neutral-500">{c.approvedAt ? "يظهر العقد للعميل في «العروض والعقود» ببوابته، ويوقّعه بالاسم والتوقيع المرسوم، ويُحفظ وقت التوقيع وبصمة النص." : "اعتمد نص العقد أولاً، ثم أرسله للعميل للتوقيع."}</p>
                </ActionForm>
              )}
            </div>
          )}
        </section>
      )}
      <DocumentsSection ownerType="contract" ownerId={c.id} documents={c.documents} userId={user.id} canUpload={can(user, "clients", "EDIT")} canManage={can(user, "clients", "MANAGE")} />
    </div>
  );
}
