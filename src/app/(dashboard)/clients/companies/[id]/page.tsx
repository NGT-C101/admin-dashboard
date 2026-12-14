import Link from "next/link";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import { notFound } from "next/navigation";
import { FileSignature, Plus } from "lucide-react";
import ContractsTable, { CONTRACT_INCLUDE } from "@/components/ContractsTable";
import ImageUploader from "@/components/ImageUploader";
import OrgTile from "@/components/clients/OrgTile";
import ClientAlertBanner from "@/components/clients/ClientAlertBanner";
import { companyCode, logoUrl } from "@/lib/crm";
import { removeCompanyLogo, uploadCompanyLogo } from "../../logo-actions";
import DocumentsSection from "@/components/DocumentsSection";
import { INTERACTION_INCLUDE, InteractionForm, InteractionList } from "@/components/InteractionsSection";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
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

const TABS = ["overview", "compliance", "workers", "branches", "documents", "contracts", "communications", "transactions"] as const;

export default async function CompanyPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; edit?: string; svc?: string }>;
}) {
  const user = await requireSection("clients");
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "overview";

  const company = await db.company.findUnique({
    where: { id },
    include: { client: true, compliance: true, _count: { select: { documents: true, contracts: true, interactions: true, transactions: true, branches: true, workers: { where: { status: { in: TRACKED_STATUSES } } } } } },
  });
  if (!company) notFound();
  const base = `/clients/companies/${id}`;
  const logo = logoUrl("company", company);
  const rate = saudizationRate(company.saudiCount, company.nonSaudiCount);
  const crLeft = company.crExpiry ? daysUntil(company.crExpiry) : null;
  const openTx = await db.transaction.count({ where: { companyId: id, stage: { kind: "OPEN" } } });
  const cItems = companyItems(company, company.compliance, riyadhToday());
  const cScore = complianceScore(cItems.map((i) => i.state));
  const cIssues = cItems.filter((i) => i.state === "expired" || i.state === "soon").length;

  return (
    <div className="space-y-6">
      <PageHeader title="ملف الشركة" crumbs={[
        { label: "العملاء", href: "/clients/directory" },
        { label: company.client.name, href: `/clients/directory/${company.client.id}` },
        { label: company.name },
      ]} />
      <ClientAlertBanner client={company.client} showClient />
      <section className="overflow-hidden rounded-3xl border border-gold-500/35 bg-gradient-to-br from-navy-900 via-navy-800 to-[#1B3268] text-white shadow-2xl shadow-black/40">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="relative mx-auto shrink-0 sm:mx-0">
            <OrgTile name={company.name} logo={logo} size="xl" ring />
            {can(user, "clients", "EDIT") && (
              <div className="absolute -bottom-3 inset-x-0 flex justify-center gap-1">
                <ImageUploader action={uploadCompanyLogo} id={company.id} has={!!logo} mode="contain" labels={["إضافة الشعار", "تغيير الشعار"]} />
                {logo && <form action={removeCompanyLogo}><input type="hidden" name="id" value={company.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white">حذف</button></form>}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 text-center sm:text-right">
            <span dir="ltr" className="inline-block rounded-lg bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-2.5 py-0.5 font-display text-sm font-extrabold tracking-wide text-navy-950">{companyCode(company.number)}</span>
            <h1 className="!text-white text-3xl font-bold">{company.name}</h1>
            <p className="text-navy-100">{[company.legalForm, company.city, company.activity].filter(Boolean).join(" · ")}</p>
            <p className="text-sm">المالك: <Link href={`/clients/directory/${company.client.id}`} className="text-gold-300 hover:underline">{company.client.name}</Link></p>
            <div className="flex flex-wrap justify-center gap-2 pt-2 sm:justify-start">
              {can(user, "clients", "EDIT") && <Link href={`/clients/contracts/new?clientId=${company.clientId}&companyId=${id}`} className="btn-secondary !py-1.5"><FileSignature size={16} /> عقد</Link>}
              {can(user, "requests", "EDIT") && <Link href={`/requests/all/new?companyId=${id}`} className="btn-primary !py-1.5"><Plus size={16} /> معاملة جديدة</Link>}
            </div>
          </div>
          {rate !== null && (
            <div className="mx-auto flex shrink-0 flex-col items-center gap-1 sm:mx-0">
              <div className="relative size-24">
                <svg viewBox="0 0 84 84" className="size-24 -rotate-90" aria-hidden="true">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
                  <circle cx="42" cy="42" r="34" fill="none" stroke="#10B981" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(rate / 100) * 213.6} 213.6`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center stat-value text-2xl text-white">{rate}%</span>
              </div>
              <div className="text-xs font-semibold text-emerald-300">نسبة السعودة</div>
              {company.nitaqat && <div className="mt-1"><NitaqatBadge value={company.nitaqat} /></div>}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-white/10 bg-white/10 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["السجل التجاري", company.crNumber ? <span dir="ltr">{company.crNumber}</span> : "—"],
            ["انتهاء السجل", company.crExpiry ? <span className={crLeft! < 0 ? "text-rose-300" : crLeft! <= 60 ? "text-amber-300" : ""}>{formatDate(company.crExpiry)}{crLeft! < 0 ? " (منتهٍ)" : crLeft! <= 60 ? ` (${daysText(crLeft!)})` : ""}</span> : "—"],
            ["الرقم الموحد", company.unifiedNumber ? <span dir="ltr">{company.unifiedNumber}</span> : "—"],
            ["المعاملات", `${openTx} جارية من ${company._count.transactions}`],
            ["العقود والمستندات", `${company._count.contracts} عقد · ${company._count.documents} مستند`],
            ["الامتثال النظامي", <Link key="c" href={`${base}?tab=compliance`} className="flex items-center gap-2 hover:underline"><ScoreRing score={cScore} size="sm" dark />{cIssues > 0 && <span className="text-xs text-amber-300">{cIssues} بحاجة لتجديد</span>}</Link>],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-navy-900/60 p-4">
              <div className="text-[11px] text-navy-200">{label}</div>
              <div className="font-semibold text-white">{value}</div>
            </div>
          ))}
        </div>
      </section>

      <Tabs base={base} current={tab} tabs={[
        { key: "overview", label: "البيانات" },
        { key: "compliance", label: "الالتزامات", count: cIssues || undefined },
        { key: "workers", label: "العمالة", count: company._count.workers },
        { key: "branches", label: "الفروع", count: company._count.branches },
        { key: "documents", label: "المستندات", count: company._count.documents },
        { key: "contracts", label: "العقود", count: company._count.contracts },
        { key: "communications", label: "التواصل", count: company._count.interactions },
        { key: "transactions", label: "المعاملات", count: company._count.transactions },
      ]} />

      {tab === "overview" && <Overview />}
      {tab === "compliance" && <Compliance />}
      {tab === "workers" && <Workers />}
      {tab === "branches" && <Branches />}
      {tab === "documents" && <Documents />}
      {tab === "contracts" && <Contracts />}
      {tab === "communications" && <Communications />}
      {tab === "transactions" && <Transactions />}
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
          <div key={title} className="card p-5">
            <h2 className="font-semibold mb-3 text-neutral-700">{title}</h2>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {items.map(([l, v]) => <div key={l}><dt className="text-xs text-neutral-500">{l}</dt><dd className="font-medium">{v ?? "—"}</dd></div>)}
            </dl>
          </div>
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
