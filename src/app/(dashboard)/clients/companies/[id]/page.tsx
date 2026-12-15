import Link from "next/link";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, Building2, ChevronLeft, FileSignature, FileText, FolderOpen, GitBranch, MessageSquareText, Plus, ShieldCheck, Users } from "lucide-react";
import ContractsTable, { CONTRACT_INCLUDE } from "@/components/ContractsTable";
import ImageUploader from "@/components/ImageUploader";
import ClientAlertBanner from "@/components/clients/ClientAlertBanner";
import { companyCode, logoUrl } from "@/lib/crm";
import { removeCompanyLogo, uploadCompanyLogo } from "../../logo-actions";
import DocumentsSection from "@/components/DocumentsSection";
import { INTERACTION_INCLUDE, InteractionForm, InteractionList } from "@/components/InteractionsSection";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ClientTabs from "@/components/clients/ClientTabs";
import { Glass, SectionHead } from "@/components/clients/v2/ui";
import { BRAND } from "@/lib/brand";
import { can, requireSection } from "@/lib/auth";
import { daysText, daysUntil, saudizationRate } from "@/lib/clients";
import { db } from "@/lib/db";
import { fawziOn } from "@/lib/fawzi-settings";
import { visibleTxWhere } from "@/lib/transactions";
import { formatDate } from "@/lib/format";
import { updateCompany } from "../../actions";
import WorkersSection from "@/components/clients/WorkersSection";
import BranchesSection from "@/components/clients/BranchesSection";
import { OPEN_TX, RENEWAL_SERVICE_WORDS, findServiceId } from "@/lib/client-ops";
import { riyadhToday } from "@/lib/time";
import { TRACKED_STATUSES } from "@/lib/workers";
import ComplianceSection, { ScoreRing } from "@/components/clients/ComplianceSection";
import { STANDARD, companyItems, complianceScore } from "@/lib/compliance";
import { CompanyFields } from "../../fields";
import RequiredDocsCard from "@/components/clients/RequiredDocsCard";
import VaultTab from "@/components/clients/VaultTab";

const TABS = ["overview", "compliance", "workers", "branches", "documents", "contracts", "communications", "vault", "transactions"] as const;

export default async function CompanyPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; edit?: string; svc?: string; vq?: string }>;
}) {
  const user = await requireSection("clients");
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "overview";

  const company = await db.company.findUnique({
    where: { id },
    include: { client: true, compliance: true, _count: { select: { credentials: true, documents: true, contracts: true, interactions: true, transactions: true, branches: true, workers: { where: { status: { in: TRACKED_STATUSES } } } } } },
  });
  if (!company) notFound();
  const base = `/clients/companies/${id}`;
  const canVault = can(user, "clients", "MANAGE");
  const logo = logoUrl("company", company);
  const rate = saudizationRate(company.saudiCount, company.nonSaudiCount);
  const crLeft = company.crExpiry ? daysUntil(company.crExpiry) : null;
  const openTx = await db.transaction.count({ where: { companyId: id, stage: { kind: "OPEN" } } });
  const cItems = companyItems(company, company.compliance, riyadhToday());
  const cScore = complianceScore(cItems.map((i) => i.state));
  const cIssues = cItems.filter((i) => i.state === "expired" || i.state === "soon").length;

  return (
    <div className="space-y-6">
      <nav aria-label="مسار الصفحة" className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--cl-sub)]">
        <Link href="/clients/directory" className="hover:underline">العملاء</Link>
        <ChevronLeft size={14} aria-hidden="true" />
        <Link href={`/clients/directory/${company.client.id}`} className="hover:underline">{company.client.name}</Link>
        <ChevronLeft size={14} aria-hidden="true" />
        <Link href={`/clients/directory/${company.client.id}?tab=companies`} className="hover:underline">شركات العميل</Link>
        <ChevronLeft size={14} aria-hidden="true" />
        <span className="truncate">{company.name}</span>
      </nav>
      <ClientAlertBanner client={company.client} showClient />
      <header className="nx relative overflow-hidden rounded-[22px] border border-[#c9a45c]/30 bg-[#0b1530] text-[#eef2f1] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.skyline} alt="" aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-full object-cover object-left-bottom opacity-90 sm:w-[58%] [mask-image:linear-gradient(to_left,transparent,black_45%)]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0b1530] via-[#0b1530]/85 to-[#0b1530]/10" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-l from-transparent via-[#e7cf95] to-transparent" />
        <div className="relative flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <div className="flex flex-col items-center gap-1.5">
            <div className="grid size-20 place-items-center overflow-hidden rounded-2xl border border-[#e7cf95]/70 bg-gradient-to-b from-[#1a2747] to-[#0c1630] shadow-[0_0_0_4px_rgba(201,164,92,0.08)] sm:size-24">
              {logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={logo} alt={company.name} className="size-full bg-white object-contain p-2" />
                : <Building2 size={44} strokeWidth={1.5} className="text-[#e7cf95]" aria-label={company.name} />}
            </div>
            {can(user, "clients", "EDIT") && (
              <div className="flex gap-1">
                <ImageUploader action={uploadCompanyLogo} id={company.id} has={!!logo} mode="contain" labels={["إضافة الشعار", "تغيير الشعار"]} />
                {logo && <form action={removeCompanyLogo}><input type="hidden" name="id" value={company.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white">حذف</button></form>}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <span className="text-[13px] text-[#c9b48a]">ملف الشركة</span>
            <h1 className="!text-white text-[clamp(20px,3vw,30px)] font-bold leading-tight" style={{ fontFamily: "var(--font-display)" }}>{company.name}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#c8d3dc]">
              <span>رقم الشركة: <b dir="ltr" className="nx-num text-white">{companyCode(company.number)}</b></span>
              {company.legalForm && <span>{company.legalForm}</span>}
              {company.city && <span>{company.city}</span>}
              <span>المالك: <Link href={`/clients/directory/${company.client.id}`} className="text-[#e7cf95] hover:underline">{company.client.name}</Link></span>
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {can(user, "requests", "EDIT") && <Link href={`/requests/all/new?companyId=${id}`} className="nx-pill-gold !py-2 !text-[13px]">معاملة جديدة <ArrowLeft size={15} /></Link>}
              {can(user, "clients", "EDIT") && <Link href={`/clients/contracts/new?clientId=${company.clientId}&companyId=${id}`} className="nx-hero-btn" aria-label="عقد جديد" title="عقد جديد"><FileSignature size={17} /></Link>}
              <Link href={`/clients/directory/${company.clientId}?tab=companies`} className="nx-hero-btn" aria-label="كل شركات العميل" title="كل شركات العميل"><Building2 size={17} /></Link>
            </div>
          </div>
          {rate !== null && (
            <div className="mx-auto flex shrink-0 flex-col items-center gap-1 sm:mx-0">
              <div className="relative size-24">
                <svg viewBox="0 0 84 84" className="size-24 -rotate-90" aria-hidden="true">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
                  <circle cx="42" cy="42" r="34" fill="none" stroke="#d9b25f" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(rate / 100) * 213.6} 213.6`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center stat-value text-2xl text-white">{rate}%</span>
              </div>
              <div className="text-xs font-semibold text-[#e7cf95]">نسبة السعودة</div>
              {company.nitaqat && <div className="mt-1"><NitaqatBadge value={company.nitaqat} /></div>}
            </div>
          )}
        </div>
      </header>

      <Glass className="grid grid-cols-2 gap-px p-0 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["السجل التجاري", company.crNumber ? <span dir="ltr">{company.crNumber}</span> : "—"],
          ["انتهاء السجل", company.crExpiry ? <span className={crLeft! < 0 ? "text-rose-700" : crLeft! <= 60 ? "text-amber-700" : ""}>{formatDate(company.crExpiry)}{crLeft! < 0 ? " (منتهٍ)" : crLeft! <= 60 ? ` (${daysText(crLeft!)})` : ""}</span> : "—"],
          ["الرقم الموحد", company.unifiedNumber ? <span dir="ltr">{company.unifiedNumber}</span> : "—"],
          ["المعاملات", `${openTx} جارية من ${company._count.transactions}`],
          ["العقود والمستندات", `${company._count.contracts} عقد · ${company._count.documents} مستند`],
          ["الامتثال النظامي", <Link key="c" href={`${base}?tab=compliance`} className="flex items-center gap-2 hover:underline"><ScoreRing score={cScore} size="sm" />{cIssues > 0 && <span className="text-xs text-amber-700">{cIssues} بحاجة لتجديد</span>}</Link>],
        ].map(([label, value]) => (
          <div key={label as string} className="p-4">
            <div className="cl-muted text-[11px]">{label}</div>
            <div className="font-bold">{value}</div>
          </div>
        ))}
      </Glass>

      <ClientTabs base={base} current={tab} label="أقسام ملف الشركة" more={[]} main={[
        { key: "overview", label: "البيانات", icon: "basic" },
        { key: "compliance", label: "الالتزامات", icon: "compliance", count: cIssues || undefined },
        { key: "workers", label: "العمالة", icon: "workers", count: company._count.workers },
        { key: "branches", label: "الفروع", icon: "branches", count: company._count.branches },
        { key: "documents", label: "المستندات", icon: "documents", count: company._count.documents },
        { key: "contracts", label: "العقود", icon: "contracts", count: company._count.contracts },
        { key: "communications", label: "التواصل", icon: "notes", count: company._count.interactions },
        ...(canVault ? [{ key: "vault", label: "بطاقات الشركة", icon: "vault" as const, count: company._count.credentials || undefined }] : []),
        { key: "transactions", label: "المعاملات", icon: "transactions", count: company._count.transactions },
      ]} />

      {tab === "overview" && <><SectionHead icon={FileText} title="بيانات الشركة" sub="البيانات العامة والأرقام الرسمية والعمالة" /><Overview /></>}
      {tab === "compliance" && <><SectionHead icon={ShieldCheck} title="الالتزامات النظامية" sub="السجل والرخص والشهادات ومواعيد تجديدها" /><Compliance /></>}
      {tab === "workers" && <><SectionHead icon={Users} title="العمالة" sub="سجل عمالة الشركة ووثائقهم" /><Workers /></>}
      {tab === "branches" && <><SectionHead icon={GitBranch} title="الفروع" sub="فروع الشركة وسجلاتها ورخصها" /><Branches /></>}
      {tab === "documents" && <><SectionHead icon={FolderOpen} title="المستندات" sub="مستندات الشركة والتحقق من جاهزيتها للخدمات" /><Documents /></>}
      {tab === "contracts" && <><SectionHead icon={FileSignature} title="العقود" sub="عقود الخدمات المبرمة مع الشركة" /><Contracts /></>}
      {tab === "communications" && <><SectionHead icon={MessageSquareText} title="التواصل" sub="سجل التواصل الخاص بالشركة" /><Communications /></>}
      {tab === "vault" && canVault && <VaultTab clientId={company.clientId} base={base} companyId={id} q={(sp.vq ?? "").slice(0, 80)} />}
      {tab === "transactions" && <><SectionHead icon={ArrowLeftRight} title="المعاملات" sub="معاملات الشركة بكل مراحلها" /><Transactions /></>}
    </div>
  );

  async function Overview() {
    const c = company!;
    const [clients, reps] = await Promise.all([
      db.client.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      db.clientRepresentative.findMany({ where: { clientId: c.clientId, OR: [{ companyId: null }, { companyId: id }] }, orderBy: [{ primary: "desc" }, { name: "asc" }] }),
    ]);
    const rate = saudizationRate(c.saudiCount, c.nonSaudiCount);
    const crLeft = c.crExpiry ? daysUntil(c.crExpiry) : null;
    const groups: [string, [string, React.ReactNode][]][] = [
      ["بيانات عامة", [
        ["المالك", <Link key="o" href={`/clients/directory/${c.client.id}`} className="link">{c.client.name}</Link>],
        ["الكيان القانوني", c.legalForm], ["المدينة", c.city], ["النشاط", c.activity],
      ]],
      ["الأرقام الرسمية", [
        ["السجل التجاري", c.crNumber && <span dir="ltr">{c.crNumber}</span>],
        ["انتهاء السجل", c.crExpiry && (
          <span className={crLeft! < 0 ? "text-rose-600" : crLeft! <= 60 ? "text-amber-600" : ""}>
            {formatDate(c.crExpiry)}{crLeft! < 0 ? " (منتهٍ)" : crLeft! <= 60 ? ` (متبقٍ ${daysText(crLeft!)})` : ""}
          </span>
        )],
        ["الرقم الموحد", c.unifiedNumber && <span dir="ltr">{c.unifiedNumber}</span>],
        ["الرقم الضريبي", c.vatNumber && <span dir="ltr">{c.vatNumber}</span>],
        ["العنوان الوطني", c.nationalAddress && <span dir="ltr">{c.nationalAddress}</span>],
        ["العنوان التفصيلي", (c.streetName || c.buildingNumber || c.district || c.postalCode) && [c.buildingNumber, c.streetName, c.district, c.postalCode].filter(Boolean).join("، ")],
        ["ملف مكتب العمل", c.molFileNumber && <span dir="ltr">{c.molFileNumber}</span>],
        ["رقم التأمينات", c.gosiNumber && <span dir="ltr">{c.gosiNumber}</span>],
      ]],
      ["العمالة والسعودة", [
        ["نطاق المنشأة", <NitaqatBadge key="n" value={c.nitaqat} />],
        ["سعوديين", c.saudiCount], ["غير سعوديين", c.nonSaudiCount],
        ["نسبة السعودة", rate === null ? null : (
          <div className="flex items-center gap-2">
            <div className="h-2 w-24 rounded-full bg-neutral-200 overflow-hidden"><div className="h-full bg-emerald-600" style={{ width: `${rate}%` }} /></div>
            <span>{rate}%</span>
          </div>
        )],
      ]],
    ];
    return (
      <div className="space-y-6">
        {groups.map(([title, items]) => (
          <Glass key={title} className="p-5">
            <h3 className="cl-card-title mb-3 text-base">{title}</h3>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {items.map(([l, v]) => <div key={l} className="cl-tile min-w-0 p-3"><dt className="cl-muted text-xs">{l}</dt><dd className="mt-0.5 break-words font-bold">{v ?? "—"}</dd></div>)}
            </dl>
          </Glass>
        ))}
        {reps.length > 0 && (
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2"><h2 className="font-semibold text-neutral-700">المفوّضون</h2><Link href={`/clients/directory/${c.clientId}?tab=representatives`} className="link ms-auto text-sm">إدارة</Link></div>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {reps.map((r) => <li key={r.id}><b>{r.name}</b> <span className="text-xs text-neutral-500">{[r.role, r.canSign ? "مخوّل بالتوقيع" : null].filter(Boolean).join(" · ")}</span>{r.phone && <span dir="ltr" className="block text-xs text-neutral-500 text-right">{r.phone}</span>}</li>)}
            </ul>
          </div>
        )}
        {c.notes && <div className="card p-5 text-sm text-neutral-600 whitespace-pre-line">{c.notes}</div>}
        {can(user, "clients", "EDIT") && <Collapsible label="تعديل بيانات الشركة">
          <ActionForm action={updateCompany} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
            <CompanyFields company={c} clients={clients} />
          </ActionForm>
        </Collapsible>}
      </div>
    );
  }

  async function Compliance() {
    const [records, crOpenTx, ...svc] = await Promise.all([
      db.companyCompliance.findMany({ where: { companyId: id }, orderBy: { title: "asc" }, include: { transactions: { where: OPEN_TX, select: { id: true, number: true } } } }),
      db.transaction.findFirst({ where: { companyId: id, ...OPEN_TX, title: { contains: "السجل التجاري" } }, select: { id: true, number: true } }),
      findServiceId(["تجديد السجل", "السجل التجاري"]),
      ...STANDARD.map((s) => findServiceId(s.services)),
    ]);
    const services: Record<string, string | null> = { CR: svc[0] };
    STANDARD.forEach((s, i) => { services[s.kind] = svc[i + 1]; });
    return (
      <ComplianceSection company={company!} today={riyadhToday()} services={services} editKey={sp.edit} crOpenTx={crOpenTx}
        records={records.map(({ transactions, ...r }) => ({ ...r, openTx: transactions }))}
        edit={can(user, "clients", "EDIT")} manage={can(user, "clients", "MANAGE")} canTx={can(user, "requests", "EDIT")} />
    );
  }

  async function Branches() {
    const branches = await db.companyBranch.findMany({ where: { companyId: id }, orderBy: { name: "asc" } });
    return <BranchesSection companyId={id} branches={branches} today={riyadhToday()} edit={can(user, "clients", "EDIT")} manage={can(user, "clients", "MANAGE")} editId={sp.edit} />;
  }

  async function Workers() {
    const [workers, serviceId] = await Promise.all([
      db.companyWorker.findMany({ where: { companyId: id }, include: { transactions: { where: OPEN_TX, select: { id: true, number: true } } } }),
      findServiceId(RENEWAL_SERVICE_WORDS.worker),
    ]);
    return (
      <WorkersSection companyId={id} today={riyadhToday()} serviceId={serviceId} editId={sp.edit}
        workers={workers.map(({ transactions, ...w }) => ({ ...w, openTx: transactions }))}
        edit={can(user, "clients", "EDIT")} manage={can(user, "clients", "MANAGE")} canTx={can(user, "requests", "EDIT")} />
    );
  }

  async function Documents() {
    const [documents, services] = await Promise.all([
      db.document.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" }, include: { uploadedBy: { select: { name: true } } } }),
      db.serviceType.findMany({ where: { active: true, requiredDocs: { isEmpty: false } }, orderBy: { order: "asc" }, select: { id: true, name: true, requiredDocs: true } }),
    ]);
    const svc = services.find((s) => s.id === sp.svc);
    return (
      <div className="space-y-6">
        {services.length > 0 && (
          <div className="card space-y-3 p-5">
            <form className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="tab" value="documents" />
              <label className="min-w-0 flex-1 space-y-1 text-sm">
                <span className="font-semibold">هل مستندات الشركة جاهزة لخدمة معيّنة؟</span>
                <select name="svc" defaultValue={svc?.id ?? ""} className="input">
                  <option value="">اختر الخدمة</option>
                  {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <button className="btn-secondary">تحقق</button>
              <Link href="/clients/required-docs" className="link text-xs">ضبط المستندات المطلوبة</Link>
            </form>
            {svc && <RequiredDocsCard compact companyId={id} clientId={company!.clientId} serviceId={svc.id} serviceName={svc.name} required={svc.requiredDocs} canRequest={can(user, "clients", "EDIT")} />}
          </div>
        )}
        <DocumentsSection ownerType="company" ownerId={id} documents={documents} userId={user.id} canUpload={can(user, "clients", "EDIT")} canManage={can(user, "clients", "MANAGE")} />
      </div>
    );
  }

  async function Contracts() {
    const contracts = await db.contract.findMany({ where: { companyId: id }, include: CONTRACT_INCLUDE, orderBy: { startDate: "desc" } });
    return (
      <div className="space-y-4">
        {can(user, "clients", "EDIT") && <Link href={`/clients/contracts/new?clientId=${company!.clientId}&companyId=${id}`} className="btn-primary"><Plus size={16} /> عقد جديد</Link>}
        <ContractsTable contracts={contracts} />
      </div>
    );
  }

  async function Communications() {
    const [items, users] = await Promise.all([
      db.interaction.findMany({ where: { companyId: id }, include: INTERACTION_INCLUDE, orderBy: { occurredAt: "desc" } }),
      db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    return (
      <div className="space-y-4">
        {can(user, "clients", "EDIT") && (
          <Collapsible label="تسجيل تواصل جديد" defaultOpen={items.length === 0}>
            <InteractionForm clientId={company!.clientId} companies={[{ id, name: company!.name }]} users={users} fawzi={await fawziOn()} />
          </Collapsible>
        )}
        <InteractionList items={items} user={user} />
      </div>
    );
  }

  async function Transactions() {
    const transactions = await db.transaction.findMany({ where: { companyId: id, ...visibleTxWhere(user) }, include: TX_INCLUDE, orderBy: { createdAt: "desc" } });
    return <TransactionsTable transactions={transactions} />;
  }
}
