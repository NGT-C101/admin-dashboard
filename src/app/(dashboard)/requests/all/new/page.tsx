import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { createTransaction } from "../../actions";
import TransactionFields, { loadTxOptions } from "../../fields";
import RequiredDocsHint from "@/components/clients/RequiredDocsHint";
import OverdueBanner from "@/components/clients/OverdueBanner";
import TxServiceHint from "@/components/TxServiceHint";
import FormStepper from "@/components/vis/FormStepper";
import { txNumber } from "@/lib/format";
import { validDocTypesByCompany } from "@/lib/client-service";
import { DAY_MS } from "@/lib/time";

export default async function NewTransactionPage({
  searchParams,
}: { searchParams: Promise<{ companyId?: string; clientId?: string; title?: string; description?: string; serviceId?: string; workerId?: string; complianceId?: string; dealId?: string; template?: string; intake?: string }> }) {
  const user = await requireSection("requests", "EDIT");
  const sp = await searchParams;
  const { workerId, complianceId, dealId, template } = sp;
  // طلب خدمة إلكتروني من العميل: يعبّئ النموذج ويُغلق محوّلاً عند الإنشاء
  const intake = sp.intake ? await db.txIntake.findFirst({ where: { id: sp.intake, status: "NEW" }, include: { client: { select: { name: true } }, _count: { select: { documents: true } } } }) : null;
  const clientId = intake?.clientId ?? sp.clientId;
  const companyId = intake?.companyId ?? sp.companyId;
  const title = intake ? `${intake.serviceName} — ${intake.client.name}` : sp.title;
  const description = intake ? `${intake.details}\n\nمقدّم الطلب: ${intake.contactName}${intake.contactPhone ? ` — ${intake.contactPhone}` : ""}` : sp.description;
  const serviceId = intake?.serviceTypeId ?? sp.serviceId;
  const clip = (v: string | undefined, n: number) => v?.slice(0, n);
  const options = await loadTxOptions(db, clientId);
  // قوالب المعاملات: الأكثر استخداماً أولاً؛ القالب المختار يعبّئ النموذج
  const templates = await db.txTemplate.findMany({ where: { active: true }, orderBy: [{ useCount: "desc" }, { name: "asc" }], select: { id: true, name: true } });
  const tpl = template ? await db.txTemplate.findFirst({ where: { id: template, active: true } }) : null;
  const keep = new URLSearchParams(Object.entries({ companyId: sp.companyId, clientId: sp.clientId, workerId, complianceId, dealId, intake: intake?.id }).filter((e): e is [string, string] => !!e[1]));
  const tplHref = (id?: string) => { const q = new URLSearchParams(keep); if (id) q.set("template", id); const s = q.toString(); return `/requests/all/new${s ? `?${s}` : ""}`; };
  // المستندات المطلوبة لكل خدمة وما هو متوفر لكل شركة (للتلميح الفوري)
  const [reqDocs, available, slaRows, openTx] = await Promise.all([
    db.serviceType.findMany({ where: { active: true, requiredDocs: { isEmpty: false } }, select: { id: true, requiredDocs: true } }),
    validDocTypesByCompany(options.companies.map((c) => c.id)),
    db.serviceType.findMany({ where: { active: true, slaDays: { not: null } }, select: { id: true, slaDays: true } }),
    // المعاملات الجارية (للتنبيه عند فتح معاملة مكررة لنفس الشركة والخدمة)
    db.transaction.findMany({
      where: { stage: { kind: "OPEN" }, serviceTypeId: { not: null }, companyId: { in: options.companies.map((c) => c.id) } },
      select: { id: true, number: true, title: true, companyId: true, serviceTypeId: true }, take: 3000,
    }),
  ]);

  // اختصاراتي: آخر تركيبات (شركة + خدمة) فتحها الموظف خلال 180 يوماً — نقرة واحدة تعبّئ النموذج
  const mine = sp.companyId || intake || tpl ? [] : await db.transaction.findMany({
    where: { createdById: user.id, serviceTypeId: { not: null }, createdAt: { gte: new Date(Date.now() - 180 * DAY_MS) }, company: { client: { archivedAt: null } } },
    orderBy: { createdAt: "desc" }, take: 60,
    select: { companyId: true, serviceTypeId: true, company: { select: { name: true, clientId: true } }, serviceType: { select: { name: true, active: true } } },
  });
  const shortcuts: typeof mine = [];
  for (const m of mine) {
    if (!m.serviceType?.active || shortcuts.some((x) => x.companyId === m.companyId && x.serviceTypeId === m.serviceTypeId)) continue;
    shortcuts.push(m);
    if (shortcuts.length >= 6) break;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="معاملة جديدة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "جديدة" }]} />
      {clientId && <OverdueBanner clientId={clientId} showAmounts={can(user, "accounts")} />}
      {intake && (
        <p className="card border-s-4 border-gold-500 p-3 text-sm">
          تحويل طلب العميل الإلكتروني <b>{intake.client.name}</b> إلى معاملة{intake._count.documents === 1 ? " — وينتقل مرفقه إلى سجل المعاملة" : intake._count.documents > 1 ? ` — وتنتقل مرفقاته (${intake._count.documents}) إلى سجل المعاملة` : ""}، ويصله رابط المتابعة في صفحة طلباته.
        </p>
      )}
      {shortcuts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-navy-100">اختصاراتي:</span>
          {shortcuts.map((m) => (
            <Link key={`${m.companyId}-${m.serviceTypeId}`} prefetch={false}
              href={`/requests/all/new?${new URLSearchParams({ clientId: m.company.clientId, companyId: m.companyId, serviceId: m.serviceTypeId! })}`}
              className="max-w-full truncate rounded-full border border-white/20 px-3 py-1.5 text-navy-100 hover:bg-white/10">
              {m.serviceType!.name} · {m.company.name}
            </Link>
          ))}
        </div>
      )}
      {templates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-navy-100">ابدأ من قالب:</span>
          {templates.map((t) => {
            const on = tpl?.id === t.id;
            return <Link key={t.id} href={on ? tplHref() : tplHref(t.id)} className={`rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{t.name}</Link>;
          })}
          <Link href="/requests/templates" className="text-xs text-gold-300 hover:underline">إدارة القوالب</Link>
        </div>
      )}
      <div className="card p-5">
        {options.companies.length > 0 && <FormStepper steps={[
          { label: "الشركة والخدمة", fields: ["companyId", "serviceTypeId"], required: true },
          { label: "العنوان والمسؤول", fields: ["title", "assigneeId", "priority"] },
          { label: "الجهة والمنصة", fields: ["govEntityId", "platformRef"] },
          { label: "الأتعاب والرسوم", fields: ["fee", "govFees"] },
          { label: "الموعد والتفاصيل", fields: ["dueDate", "description"] },
        ]} />}
        {options.companies.length === 0 ? (
          <p className="text-sm text-neutral-600">
            يجب تسجيل شركة أولاً. انتقل إلى <Link href="/clients/directory" className="link">العملاء</Link> وأضف العميل وشركته.
          </p>
        ) : (
          <ActionForm key={tpl?.id ?? "none"} action={createTransaction} submitLabel="إنشاء المعاملة">
            {tpl && <input type="hidden" name="templateId" value={tpl.id} />}
            {workerId && <input type="hidden" name="workerId" value={workerId} />}
            {complianceId && <input type="hidden" name="complianceId" value={complianceId} />}
            {dealId && <input type="hidden" name="dealId" value={dealId} />}
            {intake && <input type="hidden" name="intakeId" value={intake.id} />}
            <TransactionFields options={options} companyId={companyId}
              preset={tpl ? {
                title: tpl.title, description: tpl.description ?? undefined, serviceId: tpl.serviceTypeId ?? undefined, priority: tpl.priority,
                fee: tpl.fee?.toString(), govFees: tpl.govFees?.toString(), confidential: tpl.confidential, assigneeId: tpl.assigneeId ?? undefined,
              } : { title: clip(title, 200), description: clip(description, 2000), serviceId: clip(serviceId, 40) }} />
            {tpl && tpl.steps.length > 0 && <p className="text-xs text-neutral-500">خطوات القالب ({tpl.steps.length}) تحل محل خطوات الخدمة: {tpl.steps.join(" ← ")}</p>}
            <TxServiceHint sla={Object.fromEntries(slaRows.map((s) => [s.id, s.slaDays!]))}
              open={openTx.map((t) => ({ id: t.id, no: txNumber(t.number), title: t.title, companyId: t.companyId, serviceTypeId: t.serviceTypeId! }))} />
            <RequiredDocsHint required={Object.fromEntries(reqDocs.map((s) => [s.id, s.requiredDocs]))} available={available} />
          </ActionForm>
        )}
      </div>
    </div>
  );
}
