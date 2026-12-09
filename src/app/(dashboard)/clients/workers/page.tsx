import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { IdCard, RefreshCcw, ShieldAlert, Users } from "lucide-react";
import { ExpiryCell, renewalHref } from "@/components/clients/WorkersSection";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { OPEN_TX, RENEWAL_SERVICE_WORDS, findServiceId } from "@/lib/client-ops";
import { db } from "@/lib/db";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { TRACKED_STATUSES, WORKER_DOCS, WORKER_STATUS_LABELS, WORKER_STATUS_STYLES, nearestExpiry } from "@/lib/workers";

export const metadata = { title: "العمالة والإقامات" };
type SP = { f?: string; q?: string; mine?: string };
const FILTERS: [string, string][] = [["expired", "منتهية"], ["30", "خلال 30 يوماً"], ["60", "خلال 60 يوماً"], ["all", "كل العمالة"]];

export default async function WorkersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const today = riyadhToday();
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : "60";
  const mine = sp.mine === "1";
  const until = (n: number) => new Date(today.getTime() + (n + 1) * DAY_MS);
  const anyBefore = (d: Date): Prisma.CompanyWorkerWhereInput => ({ OR: WORKER_DOCS.map(([k]) => ({ [k]: { lt: d } })) });
  const range: Prisma.CompanyWorkerWhereInput = f === "expired" ? anyBefore(today) : f === "30" ? anyBefore(until(30)) : f === "60" ? anyBefore(until(60)) : {};
  const ar = await arLookup(q, ["CompanyWorker", "Company"]);
  const search: Prisma.CompanyWorkerWhereInput = q ? { OR: [
    { name: { contains: q, mode: "insensitive" } }, { iqamaNumber: { contains: q } }, ...arIn(ar, "CompanyWorker"),
    { company: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Company", "companyId"),
  ] } : {};
  const base: Prisma.CompanyWorkerWhereInput = {
    status: { in: TRACKED_STATUSES }, company: { client: { archivedAt: null, ...(mine ? { accountManagerId: user.id } : {}) } },
  };

  const [rows, total, expired, soon30, serviceId] = await Promise.all([
    db.companyWorker.findMany({
      where: { AND: [base, range, search] }, take: 500,
      include: { company: { select: { id: true, name: true } }, transactions: { where: OPEN_TX, select: { id: true } } },
    }),
    db.companyWorker.count({ where: base }),
    db.companyWorker.count({ where: { AND: [base, anyBefore(today)] } }),
    db.companyWorker.count({ where: { AND: [base, anyBefore(until(30))] } }),
    findServiceId(RENEWAL_SERVICE_WORDS.worker),
  ]);
  const covered = rows.filter((w) => w.transactions.length).length;
  rows.sort((a, b) => (nearestExpiry(a)?.date.getTime() ?? Infinity) - (nearestExpiry(b)?.date.getTime() ?? Infinity));
  const canTx = can(user, "requests", "EDIT");
  const href = (o: Partial<SP>) => {
    const u = new URLSearchParams(Object.entries({ f, q, mine: mine ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/clients/workers?${u}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader title="العمالة والإقامات" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "العمالة والإقامات" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="عمالة نتابعها" value={total} icon={Users} />
        <Kpi label="وثائق منتهية" value={expired} tone={expired ? "text-rose-300" : "text-white"} icon={ShieldAlert} hint="إقامة أو رخصة عمل أو تأمين أو جواز" />
        <Kpi label="تنتهي خلال 30 يوماً" value={soon30} tone={soon30 ? "text-gold-300" : "text-white"} icon={IdCard} />
        <Kpi label="عليها معاملة جارية" value={covered} tone="text-emerald-300" icon={RefreshCcw} hint="من نتائج الفلتر الحالي" />
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={href({ f: k })} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
        ))}
        <Link href={href({ mine: mine ? undefined : "1" })} className={`rounded-full px-3 py-1.5 text-sm border ${mine ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>عملائي فقط</Link>
      </div>
      <SearchBox placeholder="اسم العامل أو رقم الإقامة أو الشركة" defaultValue={q}>
        <input type="hidden" name="f" value={f} />{mine && <input type="hidden" name="mine" value="1" />}
      </SearchBox>
      <div className="card overflow-x-auto p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد عمالة ضمن هذا الفلتر ✅</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr><th className="p-3 text-start">العامل</th><th className="p-3 text-start">الشركة</th>{WORKER_DOCS.map(([k, l]) => <th key={k} className="p-3 text-start">{l}</th>)}<th className="p-3" /></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((w) => (
                <tr key={w.id}>
                  <td className="p-3">
                    <div className="font-semibold">{w.name}</div>
                    <div className="text-xs text-neutral-500">{w.iqamaNumber && <span dir="ltr">{w.iqamaNumber}</span>}{w.status !== "ACTIVE" && <> <Badge className={WORKER_STATUS_STYLES[w.status]}>{WORKER_STATUS_LABELS[w.status]}</Badge></>}</div>
                  </td>
                  <td className="p-3"><Link href={`/clients/companies/${w.company.id}?tab=workers`} className="link">{w.company.name}</Link></td>
                  {WORKER_DOCS.map(([k]) => <td key={k} className="p-3"><ExpiryCell date={w[k]} today={today} /></td>)}
                  <td className="p-3 whitespace-nowrap text-xs">
                    {w.transactions.length ? <Link href={`/requests/all/${w.transactions[0].id}`} className="link">معاملة جارية</Link>
                      : canTx && <Link href={renewalHref(w.companyId, w, serviceId, today)} className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"><RefreshCcw size={13} /> معاملة تجديد</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
