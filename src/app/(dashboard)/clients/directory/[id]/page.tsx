import Link from "next/link";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, FileBarChart, FileSignature, FileText, MessageCircle, Plus } from "lucide-react";
import ClientAlertsView from "@/components/ClientAlertsView";
import ImageUploader from "@/components/ImageUploader";
import OrgTile from "@/components/clients/OrgTile";
import { HEALTH_COLORS, HEALTH_LABELS, clientCode, companyCode, logoUrl } from "@/lib/crm";
import { clientStats } from "@/lib/crm-data";
import { removeClientLogo, uploadClientLogo } from "../../logo-actions";
import ContractsTable, { CONTRACT_INCLUDE } from "@/components/ContractsTable";
import DocumentsSection from "@/components/DocumentsSection";
import { INTERACTION_INCLUDE, InteractionForm, InteractionList } from "@/components/InteractionsSection";
import TransactionsTable, { TX_INCLUDE } from "@/components/TransactionsTable";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import { can, requireSection } from "@/lib/auth";
import { getClientAlerts } from "@/lib/client-alerts";
import { CLIENT_STATUS_LABELS, CLIENT_STATUS_STYLES, saudizationRate, whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { visibleTxWhere } from "@/lib/transactions";
import { CHANNEL_LABELS, CHANNEL_STYLES, deliveryNumber, itemLines } from "@/lib/deliveries";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { createCompany, toggleArchiveClient, updateClient } from "../../actions";
import { ClientFields, CompanyFields } from "../../fields";

const TABS = ["overview", "companies", "documents", "contracts", "communications", "transactions"] as const;

export default async function ClientPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireSection("clients");
  const { id } = await params;
  const tab = (TABS as readonly string[]).includes((await searchParams).tab ?? "") ? (await searchParams).tab! : "overview";

  const client = await db.client.findUnique({
    where: { id },
    include: {
      accountManager: { select: { name: true } },
      companies: { orderBy: { createdAt: "asc" }, include: { _count: { select: { transactions: true, documents: true } } } },
      _count: { select: { documents: true, contracts: true, interactions: true } },
    },
  });
  if (!client) notFound();

  const txWhere = { company: { clientId: id } };
  const [txCount, openTx, fees, users, lastContact] = await Promise.all([
    db.transaction.count({ where: txWhere }),
    db.transaction.count({ where: { ...txWhere, stage: { kind: "OPEN" } } }),
    db.transaction.aggregate({ where: { ...txWhere, stage: { kind: { not: "CANCELLED" } } }, _sum: { fee: true } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.interaction.findFirst({ where: { clientId: id }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true } }),
  ]);
  const wa = whatsappLink(client.phone);
  const logo = logoUrl("client", client);
  const health = (await clientStats([client])).get(client.id)!.health;
  const base = `/clients/directory/${id}`;

  return (
    <div className="space-y-6">
      <PageHeader title="ملف العميل" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: client.name }]} />
      {client.archivedAt && (
        <div className="rounded-lg bg-neutral-200 p-3 text-sm text-neutral-700">
          هذا العميل مؤرشف منذ {formatDate(client.archivedAt)}، ولا يظهر في القوائم والتنبيهات.
        </div>
      )}
      <section className="overflow-hidden rounded-3xl border border-gold-500/35 bg-gradient-to-br from-navy-900 via-navy-800 to-[#1B3268] text-white shadow-2xl shadow-black/40">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="relative mx-auto shrink-0 sm:mx-0">
            <OrgTile name={client.name} logo={logo} size="xl" ring />
            {can(user, "clients", "EDIT") && (
              <div className="absolute -bottom-3 inset-x-0 flex justify-center gap-1">
                <ImageUploader action={uploadClientLogo} id={client.id} has={!!logo} mode="contain" labels={["إضافة الشعار", "تغيير الشعار"]} />
                {logo && <form action={removeClientLogo}><input type="hidden" name="id" value={client.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white">حذف</button></form>}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 text-center sm:text-right">
            <span dir="ltr" className="inline-block rounded-lg bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-2.5 py-0.5 font-display text-sm font-extrabold tracking-wide text-navy-950">{clientCode(client.number)}</span>
            <h1 className="!text-white text-3xl font-bold">{client.name}{client.vip && <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-gold-300 to-gold-600 px-2.5 py-0.5 align-middle text-sm font-bold text-navy-950"><span role="img" aria-hidden="true">👑</span> عميل مميز</span>}</h1>
            <p className="text-navy-100">{[client.city, client.nationality, client.source && `المصدر: ${client.source}`].filter(Boolean).join(" · ")}</p>
            <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
              <Badge className={CLIENT_STATUS_STYLES[client.status]}>{CLIENT_STATUS_LABELS[client.status]}</Badge>
              {client.accountManager && <span className="text-xs text-gold-300">المسؤول: {client.accountManager.name}</span>}
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2 sm:justify-start">
              {wa && <a href={wa} target="_blank" rel="noopener" className="btn-secondary !py-1.5"><MessageCircle size={16} className="text-emerald-600" /> واتساب</a>}
              {can(user, "clients", "EDIT") && <Link href={`/clients/contracts/new?clientId=${id}`} className="btn-secondary !py-1.5"><FileSignature size={16} /> عقد</Link>}
              {can(user, "requests", "EDIT") && <Link href={`/requests/quotes/new?clientId=${id}`} className="btn-secondary !py-1.5"><FileText size={16} /> عرض سعر</Link>}
              <Link href={`/clients/directory/${id}/report`} className="btn-secondary !py-1.5"><FileBarChart size={15} /> التقرير الشهري</Link>
              {can(user, "clients", "MANAGE") && (
                <form action={toggleArchiveClient}>
                  <input type="hidden" name="id" value={id} />
                  <button className="btn-secondary !py-1.5">{client.archivedAt ? <><ArchiveRestore size={15} /> إلغاء الأرشفة</> : <><Archive size={15} /> أرشفة</>}</button>
                </form>
              )}
              {can(user, "requests", "EDIT") && <Link href={`/requests/all/new?clientId=${id}`} className="btn-primary !py-1.5"><Plus size={16} /> معاملة جديدة</Link>}
            </div>
          </div>
          {health && (
            <div className="mx-auto flex shrink-0 flex-col items-center gap-1 sm:mx-0" title={health.reasons.join("، ") || "لا ملاحظات"}>
              <div className="relative size-24">
                <svg viewBox="0 0 84 84" className="size-24 -rotate-90" aria-hidden="true">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
                  <circle cx="42" cy="42" r="34" fill="none" stroke={HEALTH_COLORS[health.level]} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(health.score / 100) * 213.6} 213.6`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center stat-value text-2xl text-white">{health.score}</span>
              </div>
              <div className="text-xs font-semibold" style={{ color: HEALTH_COLORS[health.level] }}>{HEALTH_LABELS[health.level]}</div>
              <div className="text-[10px] text-navy-200">مؤشر صحة العلاقة</div>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-white/10 bg-white/10 lg:grid-cols-5">
          {[
            ["الشركات", client.companies.length],
            ["معاملات جارية", openTx],
            ["كل المعاملات", txCount],
            ["إجمالي الأتعاب", formatSAR(fees._sum.fee ?? 0)],
            ["آخر تواصل", lastContact ? formatDateTime(lastContact.occurredAt) : "—"],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-navy-900/60 p-4">
              <div className="text-[11px] text-navy-200">{label}</div>
              <div className="font-semibold text-white">{value}</div>
            </div>
          ))}
        </div>
        {health && health.reasons.length > 0 && (
          <p className="border-t border-white/10 bg-navy-950/40 px-5 py-2 text-xs text-navy-100">ما يؤثر على المؤشر: {health.reasons.join(" · ")}</p>
        )}
      </section>

      <Tabs base={base} current={tab} tabs={[
        { key: "overview", label: "نظرة عامة" },
        { key: "companies", label: "الشركات", count: client.companies.length },
        { key: "documents", label: "المستندات", count: client._count.documents },
        { key: "contracts", label: "العقود", count: client._count.contracts },
        { key: "communications", label: "التواصل", count: client._count.interactions },
        { key: "transactions", label: "المعاملات", count: txCount },
      ]} />

      {tab === "overview" && <Overview />}
      {tab === "companies" && <Companies />}
      {tab === "documents" && <Documents />}
      {tab === "contracts" && <Contracts />}
      {tab === "communications" && <Communications />}
      {tab === "transactions" && <Transactions />}
    </div>
  );

  async function Overview() {
    const alerts = await getClientAlerts({ clientId: id });
    const info: [string, React.ReactNode][] = [
      ["رقم الهوية / الإقامة", client!.nationalId],
      ["الجوال", client!.phone && <span dir="ltr">{client!.phone}</span>],
      ["جوال آخر", client!.phone2 && <span dir="ltr">{client!.phone2}</span>],
      ["البريد", client!.email],
      ["الجنسية", client!.nationality],
      ["المدينة", client!.city],
      ["المصدر", client!.source],
      ["تاريخ التسجيل", formatDate(client!.createdAt)],
    ];
    return (
      <div className="space-y-6">
        <div className="card p-5">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {info.map(([l, v]) => <div key={l}><dt className="text-xs text-neutral-500">{l}</dt><dd className="font-medium">{v || "—"}</dd></div>)}
          </dl>
          {client!.notes && <p className="mt-4 text-sm text-neutral-600 whitespace-pre-line border-t border-neutral-100 pt-4">{client!.notes}</p>}
        </div>
        {can(user, "clients", "EDIT") && (
          <Collapsible label="تعديل بيانات العميل">
            <ActionForm action={updateClient} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
              <ClientFields client={client!} users={users} />
            </ActionForm>
          </Collapsible>
        )}
        <h2 className="text-lg font-semibold">تنبيهات العميل</h2>
        <ClientAlertsView alerts={alerts} hideClient />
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

  async function Communications() {
    const items = await db.interaction.findMany({ where: { clientId: id }, include: INTERACTION_INCLUDE, orderBy: { occurredAt: "desc" } });
    return (
      <div className="space-y-4">
        {can(user, "clients", "EDIT") && (
          <Collapsible label="تسجيل تواصل جديد" defaultOpen={items.length === 0}>
            <InteractionForm clientId={id} companies={client!.companies} users={users} />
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
        <TransactionsTable transactions={transactions} showCompany />
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">سجل تسليم المخرجات <span className="text-sm font-normal text-neutral-500">({deliveries.length})</span></h2>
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
