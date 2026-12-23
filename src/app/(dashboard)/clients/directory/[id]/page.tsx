import { MyReminders, PrivateNoteCard, RemindMe } from "@/components/ease/PersonalTools";
import Link from "next/link";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import ClientAlertsView from "@/components/ClientAlertsView";
import ClientNx from "@/components/nx/ClientNx";
import ClientAlertBanner, { ALERT_LEVEL_LABELS } from "@/components/clients/ClientAlertBanner";
import { saveClientAlert } from "../../alert-actions";
import { getOpportunities } from "@/lib/opportunities";
import { OPP_KINDS } from "@/lib/opportunity-kinds";
import OrgTile from "@/components/clients/OrgTile";
import { companyCode, logoUrl } from "@/lib/crm";
import { clientStats } from "@/lib/crm-data";
import ContractsTable, { CONTRACT_INCLUDE } from "@/components/ContractsTable";
import DocumentsSection from "@/components/DocumentsSection";
import { INTERACTION_INCLUDE, InteractionForm, InteractionList } from "@/components/InteractionsSection";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { can, requireSection } from "@/lib/auth";
import { getClientAlerts } from "@/lib/client-alerts";
import { saudizationRate } from "@/lib/clients";
import { db } from "@/lib/db";
import { visibleTxWhere } from "@/lib/transactions";
import { CHANNEL_LABELS, CHANNEL_STYLES, deliveryNumber, itemLines } from "@/lib/deliveries";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { LowBadge, ScoreDots, SurveyBadge } from "@/components/pr/SurveyParts";
import { surveyNumber, surveyStats } from "@/lib/surveys";
import { DEAL_STAGE_LABELS, DEAL_STAGE_STYLES, dealCode } from "@/lib/deals";
import { createCompany, updateClient } from "../../actions";
import { ClientFields, CompanyFields } from "../../fields";
import RepsSection from "@/components/clients/RepsSection";
import ActivityLog from "@/components/nx/ActivityLog";
import { clientTimeline } from "@/lib/client-timeline";
import { clientFormOptions } from "@/lib/client-ops";
import { riyadhToday } from "@/lib/time";
import PackageMeter from "@/components/clients/PackageMeter";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import { packageUsage } from "@/lib/client-service";
import { countAr, COMPLAINT_SEVERITY_LABELS, COMPLAINT_SEVERITY_STYLES, COMPLAINT_STATUS_LABELS, COMPLAINT_STATUS_STYLES, complaintCode } from "@/lib/client-service-labels";
import { deletePrice, savePrice } from "../../price-actions";
import RenewalList from "@/components/clients/RenewalList";
import { remindable, renewalPlan } from "@/lib/renewals";
import { renewalQuote, renewalTransactions } from "../../renewal-actions";
import OnboardingCard from "@/components/clients/OnboardingCard";
import { QUALITY_FIELDS, clientCheck } from "@/lib/client-quality";
import FawziAskCard from "@/components/FawziAskCard";
import { fawziOn } from "@/lib/fawzi-settings";
import { clientBrief } from "../../fawzi-client-actions";
import ClientBanner from "@/components/clients/ClientBanner";
import ClientTabs from "@/components/clients/ClientTabs";
import CompanyPicker from "@/components/clients/CompanyPicker";
import AdvisorTab from "@/components/clients/AdvisorTab";
import ArchiveTab from "@/components/clients/ArchiveTab";
import FinanceTab from "@/components/clients/FinanceTab";
import VaultTab from "@/components/clients/VaultTab";
import PortalTab from "@/components/clients/PortalTab";
import HealthTab from "@/components/clients/HealthTab";
import JourneyTab from "@/components/clients/JourneyTab";
import IdentityTab from "@/components/clients/IdentityTab";
import LicensesTab from "@/components/clients/LicensesTab";
import OverviewTop from "@/components/clients/v2/OverviewTop";
import IdentityHero from "@/components/clients/v2/IdentityHero";
import DocumentsV2 from "@/components/clients/v2/DocumentsV2";
import ProjectsV2 from "@/components/clients/v2/ProjectsV2";
import CompaniesV2 from "@/components/clients/v2/CompaniesV2";
import { Glass, SectionHead } from "@/components/clients/v2/ui";
import { ArrowLeftRight, ChevronLeft, FileText, MessageSquareText } from "lucide-react";

const TABS = ["overview", "basic", "identity", "health", "licenses", "journey", "archive", "finance", "advisor", "vault", "timeline", "representatives", "companies", "documents", "contracts", "communications", "complaints", "renewals", "transactions", "projects", "notes", "portal"] as const;

export default async function ClientPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; edit?: string; done?: string; err?: string; co?: string; lf?: string; aq?: string; ac?: string; vq?: string; vc?: string; dq?: string; dt?: string; pq?: string; cq?: string }>;
}) {
  const user = await requireSection("clients");
  const { id } = await params;
  const sp = await searchParams;
  const asked = sp.tab === "communications" ? "notes" : sp.tab ?? "";
  const tab = (TABS as readonly string[]).includes(asked) ? asked : "overview";

  const client = await db.client.findUnique({
    where: { id },
    include: {
      accountManager: { select: { name: true } },
      companies: { orderBy: { createdAt: "asc" }, include: { _count: { select: { transactions: true, documents: true } } } },
      referredBy: { select: { id: true, name: true } },
      referrals: { select: { id: true, name: true, status: true }, orderBy: { createdAt: "desc" } },
      _count: { select: { documents: true, contracts: true, interactions: true, representatives: true, complaints: { where: { status: { not: "RESOLVED" } } } } },
    },
  });
  if (!client) notFound();

  const txWhere = { company: { clientId: id } };
  const [txCount, users, portalUnread] = await Promise.all([
    db.transaction.count({ where: txWhere }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.clientMessage.count({ where: { clientId: id, byClient: true, readAt: null } }),
  ]);
  const health = (await clientStats([client])).get(client.id)!.health;
  const aiOn = await fawziOn();
  const base = `/clients/directory/${id}`;

  return (
    <div className="space-y-6">
      <nav aria-label="مسار الصفحة" className="flex items-center gap-1.5 text-sm text-[var(--cl-sub)]">
        <Link href="/clients/directory" className="hover:underline">العملاء</Link>
        <ChevronLeft size={14} aria-hidden="true" />
        <span className="truncate">{client.name}</span>
      </nav>
      {client.archivedAt && (
        <div className="rounded-lg bg-neutral-200 p-3 text-sm text-neutral-700">
          هذا العميل مؤرشف منذ {formatDate(client.archivedAt)}، ولا يظهر في القوائم والتنبيهات.
        </div>
      )}
      <ClientAlertBanner client={client} />
      <ClientBanner client={client} user={user} manager={client.accountManager?.name} />

      <ClientTabs base={base} current={tab}
        main={[
          { key: "identity", label: "الهوية الرقمية", icon: "identity" },
          { key: "overview", label: "نظرة عامة", icon: "home" },
          { key: "basic", label: "البيانات الأساسية", icon: "basic" },
          ...(can(user, "clients", "MANAGE") ? [{ key: "vault", label: "بطاقات العميل", icon: "vault" as const }] : []),
          { key: "documents", label: "المستندات", icon: "documents" },
          { key: "transactions", label: "المعاملات", icon: "transactions", count: txCount },
          { key: "projects", label: "المشاريع", icon: "projects" },
          { key: "notes", label: "الملاحظات", icon: "notes", count: client._count.interactions || undefined },
          { key: "companies", label: "شركات العميل", icon: "companies", count: client.companies.length },
          { key: "portal", label: "البوابة والرسائل", icon: "portal", count: portalUnread || undefined },
        ]}
        more={[
          { key: "health", label: "صحة المنشأة", icon: "health" },
          { key: "licenses", label: "محفظة التراخيص", icon: "licenses" },
          { key: "journey", label: "رحلة المستثمر", icon: "journey" },
          { key: "archive", label: "الأرشيف", icon: "archive" },
          ...(can(user, "accounts") ? [{ key: "finance", label: "المحفظة المالية", icon: "finance" as const }] : []),
          { key: "advisor", label: "المستشار الذكي", icon: "advisor" },
          { key: "representatives", label: "المفوّضون", count: client._count.representatives },
          { key: "contracts", label: "العقود", count: client._count.contracts },
          { key: "complaints", label: "الشكاوى", count: client._count.complaints || undefined },
          { key: "renewals", label: "خطة التجديدات" },
          { key: "timeline", label: "السجل الزمني" },
        ]} />

      {tab === "overview" && <><OverviewTop clientId={id} user={user} manager={client.accountManager?.name ?? null} /><ClientNx client={client} user={user} health={health} /><Overview /></>}
      {tab === "basic" && <Basic />}
      {(tab === "identity" || tab === "health" || tab === "licenses" || tab === "journey") && <CompanyTab />}
      {tab === "finance" && can(user, "accounts") && <FinanceTab clientId={id} />}
      {tab === "advisor" && <AdvisorTab clientId={id} user={user} />}
      {tab === "vault" && can(user, "clients", "MANAGE") && <VaultTab clientId={id} base={base} q={(sp.vq ?? "").slice(0, 80)} co={sp.vc ?? ""} />}
      {tab === "portal" && <PortalTab clientId={id} user={user} />}
      {tab === "archive" && <ArchiveTab clientId={id} base={base} q={(sp.aq ?? "").slice(0, 80)} cat={sp.ac ?? ""} user={user} />}
      {tab === "timeline" && <Timeline />}
      {tab === "representatives" && <Representatives />}
      {tab === "companies" && <><CompaniesV2 clientId={id} base={base} q={(sp.cq ?? "").slice(0, 80)} canAdd={can(user, "clients", "EDIT")} /><div id="company-add" className="scroll-mt-24 space-y-3"><h3 className="cl-legacy-title">جدول الشركات وإضافة شركة</h3><Companies /></div></>}
      {tab === "documents" && <><DocumentsV2 clientId={id} base={base} q={(sp.dq ?? "").slice(0, 80)} type={sp.dt ?? ""} /><div id="doc-upload" className="scroll-mt-24"><h3 className="cl-legacy-title mb-3">إدارة مستندات العميل ورفعها</h3><Documents /></div></>}
      {tab === "projects" && <ProjectsV2 clientId={id} base={base} q={(sp.pq ?? "").slice(0, 80)} />}
      {tab === "contracts" && <Contracts />}
      {tab === "notes" && <>
        <div className="flex flex-wrap items-start gap-3"><RemindMe type="client" id={id} dark={false} /><div className="min-w-0 flex-1"><MyReminders userId={user.id} href={`/clients/directory/${id}`} /></div></div>
        <PrivateNoteCard userId={user.id} type="client" id={id} />
        <Notes />
      </>}
      {tab === "complaints" && <Complaints />}
      {tab === "renewals" && <Renewals />}
      {tab === "transactions" && <Transactions />}
    </div>
  );

  async function Timeline() {
    const { items, kinds } = await clientTimeline(id, user);
    return (
      <div className="nx nx-frame space-y-3">
        <div className="flex items-center gap-2"><h2 className="nx-h">كل ما جرى مع العميل</h2><span className="nx-label ms-auto">{items.length} حدثاً</span></div>
        <ActivityLog items={items} kinds={kinds} limit={500} wide placeholder="ابحث في المعاملات والتواصل والعروض والصفقات والمستندات…" />
      </div>
    );
  }

  async function Renewals() {
    const items = await renewalPlan({ clientId: id, pastDays: 90 });
    const tx = can(user, "requests", "EDIT");
    const err = { pick: "اختر بنداً واحداً على الأقل", none: "لا توجد بنود مختارة يمكن فتح معاملة لها (العقود والبنود التي عليها معاملة جارية لا تُفتح لها معاملات)", stage: "لا توجد مراحل معاملات معرّفة" }[sp.err ?? ""];
    return (
      <div className="card space-y-4 p-5">
        <div>
          <h2 className="font-semibold">خطة التجديدات للأشهر الاثني عشر القادمة</h2>
          <p className="text-sm text-neutral-500">كل ما ينتهي لدى العميل وشركاته وعمالته: السجلات والالتزامات النظامية والإقامات والعقود والمستندات والفروع. اختر البنود ثم أنشئ عرض سعر تجديد واحداً بها (بالأسعار الخاصة إن وُجدت)، أو افتح معاملاتها دفعة واحدة.</p>
        </div>
        {sp.done && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">تم فتح {countAr(Number(sp.done) || 0, ["معاملة تجديد واحدة", "معاملتَي تجديد", "معاملات تجديد", "معاملة تجديد"])} ✅ <Link href={`/clients/directory/${id}?tab=transactions`} className="link">عرض المعاملات</Link></p>}
        {err && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{err}</p>}
        {items.length === 0 ? <p className="text-sm text-neutral-500">لا يوجد ما ينتهي خلال السنة القادمة، أو لم تُسجَّل تواريخ الانتهاء بعد.</p> : (
          <form className="space-y-4">
            <input type="hidden" name="clientId" value={id} />
            <RenewalList items={items} selectable={tx} />
            {tx && (
              <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
                <button formAction={renewalQuote} className="btn-primary">عرض سعر تجديد للبنود المختارة</button>
                <button formAction={renewalTransactions} className="btn-secondary">فتح معاملات التجديد للبنود المختارة</button>
                {remindable(items).length > 0 && <a href={`/clients/messages/send?kind=renewals&c=${id}`} target="_blank" rel="noopener" className="btn-secondary">تذكير العميل واتساب ({remindable(items).length})</a>}
              </div>
            )}
          </form>
        )}
      </div>
    );
  }

  async function Complaints() {
    const rows = await db.clientComplaint.findMany({ where: { clientId: id }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], include: { assignee: { select: { name: true } } } });
    const today = riyadhToday();
    return (
      <div className="card space-y-3 p-5">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">شكاوى العميل</h2>
          {can(user, "clients", "EDIT") && <Link href={`/clients/complaints?clientId=${id}`} className="link ms-auto text-sm">+ تسجيل شكوى</Link>}
        </div>
        {rows.length === 0 ? <p className="text-sm text-neutral-500">لا توجد شكاوى مسجّلة لهذا العميل.</p> : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                <Link href={`/clients/complaints/${c.id}`} className="link" dir="ltr">{complaintCode(c.number)}</Link>
                <span className="min-w-40 flex-1 font-medium">{c.subject}</span>
                <Badge className={COMPLAINT_SEVERITY_STYLES[c.severity]}>{COMPLAINT_SEVERITY_LABELS[c.severity]}</Badge>
                <Badge className={COMPLAINT_STATUS_STYLES[c.status]}>{COMPLAINT_STATUS_LABELS[c.status]}</Badge>
                <span className={`text-xs ${c.status !== "RESOLVED" && c.dueAt && c.dueAt < today ? "text-rose-600" : "text-neutral-500"}`}>
                  {[c.assignee?.name, c.status === "RESOLVED" ? `حُلّت ${formatDate(c.resolvedAt)}` : c.dueAt && `الموعد ${formatDate(c.dueAt)}`].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // الباقة الشهرية والأسعار الخاصة المتفق عليها
  async function ServiceCard() {
    const [usage, prices, services] = await Promise.all([
      packageUsage({ clientId: id }),
      db.clientPrice.findMany({ where: { clientId: id }, include: { serviceType: { select: { name: true } } }, orderBy: { serviceType: { name: "asc" } } }),
      can(user, "clients", "MANAGE") ? db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { order: "asc" } }) : [],
    ]);
    const manage = can(user, "clients", "MANAGE");
    if (!usage.length && !prices.length && !manage) return null;
    return (
      <div className="card space-y-4 p-5">
        <h2 className="font-semibold">الباقة والأسعار الخاصة</h2>
        {usage.map((u) => <PackageMeter key={u.contractId} u={u} link />)}
        {prices.length > 0 ? (
          <ul className="divide-y divide-neutral-100 text-sm">
            {prices.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="font-medium">{p.serviceType.name}</span>
                <span dir="ltr" className="tabular-nums">{formatSAR(p.price)}</span>
                {p.note && <span className="text-xs text-neutral-500">{p.note}</span>}
                {manage && <span className="ms-auto"><ConfirmForm action={deletePrice} fields={{ id: p.id }} confirm={`حذف السعر الخاص لخدمة «${p.serviceType.name}»؟`} label="حذف" className="text-xs text-rose-600 hover:underline" /></span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-neutral-500">لا توجد أسعار خاصة؛ تُستخدم الأسعار المعتادة. السعر الخاص يُقترح تلقائياً في عروض الأسعار.</p>}
        {manage && (
          <Collapsible label="إضافة أو تعديل سعر خاص">
            <ActionForm action={savePrice} submitLabel="حفظ السعر">
              <input type="hidden" name="clientId" value={id} />
              <FieldGrid>
                <Field label="الخدمة *">
                  <select name="serviceTypeId" required defaultValue="" className="input">
                    <option value="" disabled>اختر الخدمة</option>
                    {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
                <Field label="السعر قبل الضريبة (ريال) *"><input name="price" required inputMode="decimal" dir="ltr" className="input" /></Field>
                <Field label="ملاحظة"><input name="note" maxLength={200} placeholder="مثال: خصم 20% لعقد سنوي" className="input" /></Field>
              </FieldGrid>
            </ActionForm>
          </Collapsible>
        )}
      </div>
    );
  }

  async function Representatives() {
    const reps = await db.clientRepresentative.findMany({ where: { clientId: id }, include: { company: { select: { id: true, name: true } } }, orderBy: [{ primary: "desc" }, { name: "asc" }] });
    return <RepsSection clientId={id} reps={reps} companies={client!.companies.map((c) => ({ id: c.id, name: c.name }))} today={riyadhToday()}
      edit={can(user, "clients", "EDIT")} editId={sp.edit} base={`/clients/directory/${id}?tab=representatives`} />;
  }

  async function Overview() {
    const [alerts, surveys, deals, opps, check] = await Promise.all([
      getClientAlerts({ clientId: id }),
      db.survey.findMany({
        where: { clientId: id, status: { not: "CANCELLED" }, ...(user.isAdmin ? {} : { OR: [{ transactionId: null }, { transaction: visibleTxWhere(user) }] }) },
        orderBy: { createdAt: "desc" }, take: 6,
        include: { transaction: { select: { title: true } } },
      }),
      db.deal.findMany({ where: { clientId: id }, orderBy: [{ closedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }], take: 8, include: { owner: { select: { name: true } } } }),
      getOpportunities({ clientId: id }),
      clientCheck(id),
    ]);
    const sst = surveyStats(surveys.filter((x) => x.status === "ANSWERED"));
    return (
      <div className="space-y-6">
        {check && !check.onboardedAt && client!.status !== "LEAD" && <OnboardingCard c={check} edit={can(user, "clients", "EDIT")} />}
        {aiOn && (
          <FawziAskCard title="ملخص قبل المكالمة" label="جهّز لي ملخص العميل" busyText="فوزي يراجع المعاملات والتجديدات والتواصل…"
            hint="قبل الاتصال بالعميل أو زيارته: وضعه العام، وما تذكره له، وما تنتبه إليه." run={clientBrief.bind(null, id)} />
        )}
        <ServiceCard />
        {(deals.length > 0 || can(user, "clients", "EDIT")) && (
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">الصفقات</h2>
              {can(user, "clients", "EDIT") && <Link href={`/clients/pipeline/new?clientId=${id}`} className="link ms-auto text-sm">+ صفقة جديدة</Link>}
            </div>
            {deals.length === 0 ? <p className="text-sm text-neutral-500">لا توجد صفقات مسجّلة لهذا العميل.</p> : (
              <ul className="divide-y divide-neutral-100 text-sm">
                {deals.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Link href={`/clients/pipeline/${d.id}`} className="link font-medium">{d.title}</Link>
                    <span dir="ltr" className="text-[11px] text-neutral-400">{dealCode(d.number)}</span>
                    <Badge className={DEAL_STAGE_STYLES[d.stage]}>{DEAL_STAGE_LABELS[d.stage]}</Badge>
                    <span className="ms-auto text-xs text-neutral-500">{[d.value != null ? formatSAR(d.value) : null, d.owner?.name].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {opps.length > 0 && (
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">فرص بيع مقترحة</h2>
              <Link href="/clients/opportunities" className="link ms-auto text-sm">كل الفرص</Link>
            </div>
            <ul className="divide-y divide-neutral-100 text-sm">
              {opps.map((o) => (
                <li key={o.key} className="flex flex-wrap items-center gap-2 py-2">
                  <Badge className={OPP_KINDS[o.kind].style}>{OPP_KINDS[o.kind].label}</Badge>
                  <span className="font-medium">{o.title}</span>
                  <span className="text-xs text-neutral-500">{o.detail}</span>
                  {can(user, "clients", "EDIT") && <Link href={`/clients/pipeline/new?${new URLSearchParams({ clientId: id, title: o.title, source: "فرصة تلقائية", notes: o.detail, key: o.key })}`} className="link ms-auto text-xs">+ صفقة</Link>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {surveys.length > 0 && (
          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">رضا العميل</h2>
              {sst.avg != null && <span className="flex items-center gap-2 text-sm">المتوسط <ScoreDots n={Math.round(sst.avg)} /> <span className="text-neutral-500">({sst.avg} من {sst.count} {sst.count === 1 ? "تقييم" : "تقييمات"})</span></span>}
            </div>
            <ul className="divide-y divide-neutral-100 text-sm">
              {surveys.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Link href={`/pr/surveys/${x.id}`} className="link" dir="ltr">{surveyNumber(x.number)}</Link>
                  <span className="min-w-40 flex-1 text-neutral-600">{x.transaction?.title ?? "استبيان عام"}</span>
                  <SurveyBadge s={x} /><LowBadge s={x} />
                  {x.overall != null && <ScoreDots n={x.overall} />}
                  <span className="text-xs text-neutral-500">{formatDate(x.answeredAt ?? x.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <h2 id="client-alerts" className="cl-legacy-title scroll-mt-24">تنبيهات العميل</h2>
        <ClientAlertsView alerts={alerts} hideClient />
      </div>
    );
  }

  // البيانات الأساسية: بيانات العميل وتعديلها، التنبيه المثبّت، والشركات
  async function Basic() {
    const check = await clientCheck(id);
    const info: [string, React.ReactNode][] = [
      ["رقم الهوية / الإقامة", client!.nationalId],
      ["الجوال", client!.phone && <span dir="ltr">{client!.phone}</span>],
      ["جوال آخر", client!.phone2 && <span dir="ltr">{client!.phone2}</span>],
      ["البريد", client!.email],
      ["الجنسية", client!.nationality],
      ["المدينة", client!.city],
      ["المصدر", client!.source],
      ["أحاله إلينا", client!.referredBy && <Link key="ref" href={`/clients/directory/${client!.referredBy.id}`} className="link">{client!.referredBy.name}</Link>],
      ["التصنيفات", client!.tags.length > 0 && <span key="tg" className="flex flex-wrap gap-1">{client!.tags.map((t) => <Link key={t} href={`/clients/directory?tag=${encodeURIComponent(t)}`} className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700 hover:underline"># {t}</Link>)}</span>],
      ["تاريخ التسجيل", formatDate(client!.createdAt)],
    ];
    return (
      <div className="space-y-6">
        <SectionHead icon={FileText} title="البيانات الأساسية" sub="بيانات التواصل والتسجيل وتصنيفات العميل" />
        <Glass className="p-5">
          {check && check.score < 100 && (
            <p className="mb-4 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
              اكتمال البيانات {check.score}% — ينقص: {check.missing.map((k) => QUALITY_FIELDS[k]).join("، ")}
            </p>
          )}
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {info.map(([l, v]) => <div key={l} className="cl-tile min-w-0 p-3"><dt className="cl-muted text-xs">{l}</dt><dd className="mt-0.5 break-words font-bold">{v || "—"}</dd></div>)}
          </dl>
          {client!.referrals.length > 0 && (
            <p className="mt-4 border-t border-neutral-100 pt-4 text-sm">
              <b>أحال إلينا {client!.referrals.length === 1 ? "عميلاً واحداً" : client!.referrals.length === 2 ? "عميلَين" : `${client!.referrals.length} عملاء`}:</b>{" "}
              {client!.referrals.map((x, i) => <span key={x.id}>{i > 0 && "، "}<Link href={`/clients/directory/${x.id}`} className="link">{x.name}</Link></span>)}
            </p>
          )}
          {client!.notes && <p className="cl-muted mt-4 whitespace-pre-line border-t border-[var(--cl-line)] pt-4 text-sm">{client!.notes}</p>}
        </Glass>
        {can(user, "clients", "EDIT") && (
          <Collapsible label={client!.alertNote ? "تعديل التنبيه المثبّت" : "تثبيت تنبيه على العميل"}>
            <ActionForm action={saveClientAlert} submitLabel="حفظ التنبيه" resetOnSuccess={false}>
              <input type="hidden" name="clientId" value={id} />
              <p className="text-xs text-neutral-500">يظهر أعلى ملف العميل وملفات شركاته ومعاملاته لكل الموظفين (مثل: «لا تبدأ أي معاملة قبل سداد المستحقات»). اتركه فارغاً لإزالته.</p>
              <textarea name="alertNote" rows={2} maxLength={500} defaultValue={client!.alertNote ?? ""} className="input" />
              <select name="alertLevel" defaultValue={client!.alertLevel ?? "WARNING"} className="input sm:w-60">
                {Object.entries(ALERT_LEVEL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </ActionForm>
          </Collapsible>
        )}
        {can(user, "clients", "EDIT") && (
          <Collapsible label="تعديل بيانات العميل">
            <ActionForm action={updateClient} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
              <ClientFields client={client!} users={users} {...(await clientFormOptions())} />
            </ActionForm>
          </Collapsible>
        )}
        <h2 className="cl-legacy-title">الشركات</h2>
        <Companies />
      </div>
    );
  }

  // تبويبات الشركة (الهوية الرقمية، صحة المنشأة، محفظة التراخيص، رحلة المستثمر): الشركة المختارة أو الأولى
  async function CompanyTab() {
    const cos = client!.companies;
    if (!cos.length) return <p className="card p-6 text-center text-sm text-neutral-500">لا توجد شركات مسجّلة لهذا العميل. أضف شركة من «البيانات الأساسية».</p>;
    const co = cos.find((c) => c.id === sp.co) ?? cos[0];
    return (
      <div className="space-y-3">
        <CompanyPicker base={base} tab={tab} companies={cos} current={co.id} />
        {tab === "identity" && <IdentityHero companyId={co.id} />}
        {tab === "identity"
          ? <IdentityTab companyId={co.id} clientId={id} user={user} />
          : tab === "health" ? <HealthTab companyId={co.id} user={user} />
          : tab === "journey" ? <JourneyTab companyId={co.id} user={user} />
          : <LicensesTab companyId={co.id} base={base} filter={["ok", "soon", "expired"].includes(sp.lf ?? "") ? sp.lf! : "all"} user={user} />}
      </div>
    );
  }

  function Companies() {
    return (
      <div className="space-y-4">
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>الشركة</th><th>السجل التجاري</th><th>انتهاء السجل</th><th>النطاق</th><th>السعودة</th><th>المعاملات</th><th>المستندات</th></tr></thead>
            <tbody>
              {client!.companies.map((co) => {
                const rate = saudizationRate(co.saudiCount, co.nonSaudiCount);
                return (
                  <tr key={co.id}>
                    <td><div className="flex items-center gap-2"><OrgTile name={co.name} logo={logoUrl("company", co)} size="sm" /><div><Link href={`/clients/companies/${co.id}`} className="link">{co.name}</Link><div className="text-xs text-neutral-500"><span dir="ltr">{companyCode(co.number)}</span>{co.city ? ` · ${co.city}` : ""}</div></div></div></td>
                    <td dir="ltr" className="text-right">{co.crNumber ?? "—"}</td>
                    <td>{formatDate(co.crExpiry)}</td>
                    <td><NitaqatBadge value={co.nitaqat} /></td>
                    <td>{rate === null ? "—" : `${rate}%`}</td>
                    <td>{co._count.transactions}</td>
                    <td>{co._count.documents}</td>
                  </tr>
                );
              })}
              {client!.companies.length === 0 && <tr><td colSpan={7} className="text-center text-neutral-500 py-8">لا توجد شركات مسجّلة</td></tr>}
            </tbody>
          </table>
        </div>
        {can(user, "clients", "EDIT") && (
          <Collapsible label="إضافة شركة للعميل">
            <ActionForm action={createCompany} submitLabel="حفظ الشركة"><CompanyFields clientId={id} /></ActionForm>
          </Collapsible>
        )}
      </div>
    );
  }

  async function Documents() {
    const documents = await db.document.findMany({ where: { clientId: id }, orderBy: { createdAt: "desc" }, include: { uploadedBy: { select: { name: true } } } });
    return (
      <div className="space-y-3">
        <DocumentsSection ownerType="client" ownerId={id} documents={documents} userId={user.id} canUpload={can(user, "clients", "EDIT")} canManage={can(user, "clients", "MANAGE")} />
        {client!.companies.length > 0 && (
          <p className="text-sm text-neutral-600">
            💡 تُحفظ مستندات الشركات (السجل، الرخص، الشهادات) في صفحة كل شركة:{" "}
            {client!.companies.map((co, i) => (
              <span key={co.id}>{i > 0 && "، "}<Link href={`/clients/companies/${co.id}?tab=documents`} className="link">{co.name}</Link> ({co._count.documents})</span>
            ))}
          </p>
        )}
      </div>
    );
  }

  async function Contracts() {
    const contracts = await db.contract.findMany({ where: { clientId: id }, include: CONTRACT_INCLUDE, orderBy: { startDate: "desc" } });
    return (
      <div className="space-y-4">
        {can(user, "clients", "EDIT") && <Link href={`/clients/contracts/new?clientId=${id}`} className="btn-primary"><Plus size={16} /> عقد جديد</Link>}
        <ContractsTable contracts={contracts} />
      </div>
    );
  }

  // الملاحظات: ملاحظات العميل الثابتة + سجل التواصل
  async function Notes() {
    return (
      <div className="space-y-5">
        <SectionHead icon={MessageSquareText} title="الملاحظات" sub="ملاحظات الفريق عن العميل وسجل التواصل معه" />
        <Glass className="p-5">
          <h3 className="cl-card-title text-base">ملاحظات العميل</h3>
          {client!.notes
            ? <p className="mt-2 whitespace-pre-line text-sm leading-7">{client!.notes}</p>
            : <p className="cl-muted mt-2 text-sm">لا توجد ملاحظات مسجّلة. تُضاف من «البيانات الأساسية» ← تعديل بيانات العميل.</p>}
        </Glass>
        <h3 className="cl-legacy-title">سجل التواصل <span className="text-sm font-normal text-[var(--cl-sub)]">({client!._count.interactions})</span></h3>
        <Communications />
      </div>
    );
  }

  async function Communications() {
    const items = await db.interaction.findMany({ where: { clientId: id }, include: INTERACTION_INCLUDE, orderBy: { occurredAt: "desc" } });
    return (
      <div className="space-y-4">
        {can(user, "clients", "EDIT") && (
          <Collapsible label="تسجيل تواصل جديد" defaultOpen={items.length === 0}>
            <InteractionForm clientId={id} companies={client!.companies} users={users} fawzi={await fawziOn()} />
          </Collapsible>
        )}
        <InteractionList items={items} user={user} />
      </div>
    );
  }

  async function Transactions() {
    const [transactions, deliveries] = await Promise.all([
      db.transaction.findMany({ where: { ...txWhere, ...visibleTxWhere(user) }, include: TX_INCLUDE, orderBy: { createdAt: "desc" } }),
      db.delivery.findMany({
        where: { transaction: { ...txWhere, ...visibleTxWhere(user) } },
        include: { transaction: { select: { id: true, number: true, title: true } }, _count: { select: { documents: true } } },
        orderBy: { deliveredAt: "desc" },
      }),
    ]);
    const seeRequests = can(user, "requests");
    return (
      <div className="space-y-6">
        <SectionHead icon={ArrowLeftRight} title="المعاملات" sub="معاملات شركات العميل وسجل تسليم المخرجات" />
        <TransactionsTable transactions={transactions} showCompany />
        <section className="space-y-3">
          <h2 className="cl-legacy-title">سجل تسليم المخرجات <span className="text-sm font-normal text-[var(--cl-sub)]">({deliveries.length})</span></h2>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>رقم التسليم</th><th>التاريخ</th><th>المعاملة</th><th>المستلم</th><th>الطريقة</th><th>المخرجات</th></tr></thead>
              <tbody>
                {deliveries.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد تسليمات</td></tr>}
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td dir="ltr" className="text-right whitespace-nowrap">
                      {seeRequests ? <Link href={`/requests/deliverables/${d.id}/receipt`} className="link">{deliveryNumber(d.number)}</Link> : deliveryNumber(d.number)}
                    </td>
                    <td className="whitespace-nowrap text-sm">{formatDateTime(d.deliveredAt)}</td>
                    <td><Link href={`/requests/all/${d.transaction.id}`} className="link" dir="ltr">{txNumber(d.transaction.number)}</Link> {d.transaction.title}</td>
                    <td>{d.recipientName}</td>
                    <td><Badge className={CHANNEL_STYLES[d.channel]}>{CHANNEL_LABELS[d.channel]}</Badge></td>
                    <td>{d._count.documents + itemLines(d.items).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }
}
