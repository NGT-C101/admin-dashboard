import Link from "next/link";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import type { Prisma } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireSection } from "@/lib/auth";
import { arIn, arLookup } from "@/lib/ar-search";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { AlertTriangle, Building2, CalendarClock, LayoutGrid, List, Users } from "lucide-react";
import OrgSquare from "@/components/clients/OrgSquare";
import OrgTile from "@/components/clients/OrgTile";
import Kpi from "@/components/ui/Kpi";
import { saudizationRate } from "@/lib/clients";
import { companyCode, logoUrl } from "@/lib/crm";
import { createCompany } from "../actions";
import { CompanyFields } from "../fields";

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string; cr?: string }> }) {
  const user = await requireSection("clients");
  const { q, view, cr } = await searchParams;
  const tableView = view === "table";
  const ar = await arLookup(q, ["Company", "Client"]);

  const where: Prisma.CompanyWhereInput = q
    ? { client: { archivedAt: null }, OR: [
        { name: { contains: q, mode: "insensitive" } },
        { crNumber: { contains: q } },
        { unifiedNumber: { contains: q } },
        { client: { name: { contains: q, mode: "insensitive" } } },
        ...arIn(ar, "Company"), ...arIn(ar, "Client", "clientId"),
        ...(/^\s*(co)?[\s-]*\d+\s*$/i.test(q) ? [{ number: Number(q.replace(/\D/g, "")) }] : []),
      ] }
    : { client: { archivedAt: null } };

  const [companies, clients] = await Promise.all([
    db.company.findMany({
      where, orderBy: { createdAt: "desc" }, take: 200,
      include: { client: { select: { id: true, name: true } }, _count: { select: { transactions: { where: { stage: { kind: "OPEN" } } } } } },
    }),
    db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const soon = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  const now = new Date();
  const expired = companies.filter((c) => c.crExpiry && c.crExpiry < now).length;
  const expiring = companies.filter((c) => c.crExpiry && c.crExpiry >= now && c.crExpiry < soon).length;
  const rates = companies.map((c) => saudizationRate(c.saudiCount, c.nonSaudiCount)).filter((r): r is number => r !== null);
  const avgRate = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
  const shown = cr === "alert" ? companies.filter((c) => c.crExpiry && c.crExpiry < soon) : companies;
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(Object.entries({ ...(q ? { q } : {}), ...(view ? { view } : {}), ...(cr ? { cr } : {}), ...o }).filter(([, v]) => v))}`;
  const crState = (d: Date | null) => !d ? null : d < now ? ["منتهٍ", "bg-rose-500/25 text-rose-200"] : d < soon ? ["ينتهي قريباً", "bg-amber-400/25 text-amber-200"] : ["ساري", "bg-emerald-500/20 text-emerald-200"];

  return (
    <div className="space-y-6">
      <PageHeader title="الشركات" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "الشركات" }]}
        actions={<Link href="/clients/required-docs" className="btn-secondary !py-1.5">المستندات المطلوبة لكل خدمة</Link>} />

      {can(user, "clients", "EDIT") && <Collapsible label="إضافة شركة جديدة">
        {clients.length === 0 ? (
          <p className="text-sm text-neutral-600">
            يجب إضافة <Link href="/clients/directory" className="link">العميل</Link> أولاً، ثم إضافة شركاته.
          </p>
        ) : (
          <ActionForm action={createCompany} submitLabel="حفظ الشركة">
            <CompanyFields clients={clients} />
          </ActionForm>
        )}
      </Collapsible>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="الشركات" value={companies.length} icon={Building2} tone="text-white" />
        <Kpi label="سجلات منتهية" value={expired} icon={AlertTriangle} tone={expired ? "text-rose-300" : "text-white"} />
        <Kpi label="تنتهي خلال 30 يوماً" value={expiring} icon={CalendarClock} tone={expiring ? "text-amber-300" : "text-white"} />
        <Kpi label="متوسط نسبة السعودة" value={avgRate === null ? "—" : `${avgRate}%`} icon={Users} tone="text-emerald-300" />
      </div>

      <SearchBox placeholder="ابحث باسم الشركة أو السجل التجاري أو الرقم الموحد أو اسم العميل أو رمز الشركة" defaultValue={q}>
        {view && <input type="hidden" name="view" value={view} />}
      </SearchBox>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={qs({ cr: "" })} className={`rounded-full px-3 py-1.5 border ${!cr ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>الكل ({companies.length})</Link>
        <Link href={qs({ cr: "alert" })} className={`rounded-full px-3 py-1.5 border ${cr ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>سجل منتهٍ أو قريب ({expired + expiring})</Link>
        <span className="mr-auto inline-flex overflow-hidden rounded-full border border-white/20">
          <Link href={qs({ view: "" })} className={`px-3 py-1.5 ${!tableView ? "bg-white/15 text-white" : "text-navy-100"}`} aria-label="عرض البطاقات"><LayoutGrid size={15} /></Link>
          <Link href={qs({ view: "table" })} className={`px-3 py-1.5 ${tableView ? "bg-white/15 text-white" : "text-navy-100"}`} aria-label="عرض الجدول"><List size={15} /></Link>
        </span>
      </div>

      {!tableView && (shown.length === 0 ? <p className="card p-10 text-center text-neutral-500">{q ? "لا توجد نتائج" : "لا توجد شركات مسجّلة"}</p> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((co) => {
            const st = crState(co.crExpiry);
            const rate = saudizationRate(co.saudiCount, co.nonSaudiCount);
            return (
              <OrgSquare key={co.id} href={`/clients/companies/${co.id}`} name={co.name} code={companyCode(co.number)} logo={logoUrl("company", co)}
                badge={st && st[0] !== "ساري" ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st[0] === "منتهٍ" ? "bg-rose-600" : "bg-amber-500 text-navy-950"}`}>السجل {st[0]}</span> : null}
                sub={co.client.name}
                footer={<>
                  {co.nitaqat && <NitaqatBadge value={co.nitaqat} />}
                  {rate !== null && <span className="text-navy-100">· سعودة {rate}%</span>}
                  {co._count.transactions > 0 && <span className="text-navy-200">· {co._count.transactions} جارية</span>}
                </>} />
            );
          })}
        </div>
      ))}

      {tableView && <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>الشركة</th><th>المالك</th><th>السجل التجاري</th><th>المدينة</th><th>انتهاء السجل</th><th>معاملات جارية</th></tr>
          </thead>
          <tbody>
            {shown.map((co) => (
              <tr key={co.id}>
                <td><div className="flex items-center gap-2"><OrgTile name={co.name} logo={logoUrl("company", co)} size="sm" /><Link href={`/clients/companies/${co.id}`} className="link">{co.name}</Link></div></td>
                <td><Link href={`/clients/directory/${co.client.id}`} className="hover:underline">{co.client.name}</Link></td>
                <td dir="ltr" className="text-right">{co.crNumber ?? "—"}</td>
                <td>{co.city ?? "—"}</td>
                <td className={co.crExpiry && co.crExpiry < soon ? "text-rose-600 font-medium" : ""}>{formatDate(co.crExpiry)}</td>
                <td>{co._count.transactions}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={6} className="text-center text-neutral-500 py-10">{q ? "لا توجد نتائج" : "لا توجد شركات مسجّلة"}</td></tr>
            )}
          </tbody>
        </table>
      </div>}
      <p className="text-xs text-navy-200">التاريخ باللون الأحمر يعني أن السجل منتهٍ أو سينتهي خلال 30 يوماً</p>
    </div>
  );
}
