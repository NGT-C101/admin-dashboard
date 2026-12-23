import Link from "next/link";
import { Activity, FileSignature, Moon, UserPlus, Users, Wallet } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import { SaudiTileMap, type RegionKey } from "@/components/vis/Charts2";
import { regionOfCity } from "@/lib/regions";
import NitaqatBadge from "@/components/ui/NitaqatBadge";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { DAY_MS, GREGORIAN_MONTHS, riyadhToday } from "@/lib/time";

export const metadata = { title: "تحليلات العملاء" };
type Row = { key: string; label: React.ReactNode; n: number; extra?: string; href?: string };

function BarList({ title, rows, color = "bg-gold-500", empty = "لا توجد بيانات." }: { title: string; rows: Row[]; color?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-neutral-500">{empty}</p> : rows.map((r) => (
        <div key={r.key} className="space-y-1">
          <div className="flex gap-2 text-xs">
            <span className="min-w-0 truncate">{r.href ? <Link href={r.href} className="link">{r.label}</Link> : r.label}</span>
            <span className="ms-auto shrink-0 text-neutral-500">{r.n}{r.extra && ` · ${r.extra}`}</span>
          </div>
          <div className="h-2.5 rounded-full bg-neutral-100"><div className={`h-full rounded-full ${color}`} style={{ width: `${(r.n / max) * 100}%` }} /></div>
        </div>
      ))}
    </section>
  );
}

export default async function ClientAnalyticsPage() {
  const user = await requireSection("clients");
  const money = can(user, "requests");
  const today = riyadhToday();
  const yearAgo = new Date(today.getTime() - 365 * DAY_MS);
  const [clients, txAgg, recent, lastTx, contracts, companies] = await Promise.all([
    db.client.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true, status: true, city: true, source: true, createdAt: true, tags: true, referredById: true, accountManager: { select: { id: true, name: true } }, companies: { select: { id: true } } },
    }),
    db.transaction.groupBy({ by: ["companyId"], where: { createdAt: { gte: yearAgo }, stage: { kind: { not: "CANCELLED" } } }, _count: true, _sum: { fee: true } }),
    db.transaction.groupBy({ by: ["companyId"], where: { createdAt: { gte: new Date(today.getTime() - 90 * DAY_MS) } }, _count: true }),
    db.transaction.groupBy({ by: ["companyId"], _max: { createdAt: true } }),
    db.contract.findMany({ where: { cancelledAt: null, OR: [{ endDate: null }, { endDate: { gte: today } }] }, select: { clientId: true } }),
    db.company.findMany({ where: { client: { archivedAt: null } }, select: { nitaqat: true } }),
  ]);
  const coClient = new Map(clients.flatMap((c) => c.companies.map((co) => [co.id, c.id] as const)));
  const per = new Map<string, { n: number; fee: number }>();
  for (const g of txAgg) { const cid = coClient.get(g.companyId); if (!cid) continue; const x = per.get(cid) ?? { n: 0, fee: 0 }; x.n += g._count; x.fee += Number(g._sum.fee ?? 0); per.set(cid, x); }
  const activeIds = new Set(recent.map((g) => coClient.get(g.companyId)).filter(Boolean));
  const last = new Map<string, Date>();
  for (const g of lastTx) { const cid = coClient.get(g.companyId); if (cid && g._max.createdAt && (!last.get(cid) || g._max.createdAt > last.get(cid)!)) last.set(cid, g._max.createdAt); }
  const dormant = clients.filter((c) => c.status === "ACTIVE" && last.get(c.id) && last.get(c.id)! < new Date(today.getTime() - 180 * DAY_MS)).length;
  const withContract = new Set(contracts.map((c) => c.clientId));
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const newThisMonth = clients.filter((c) => c.createdAt >= monthStart).length;
  const totalFee = [...per.values()].reduce((a, x) => a + x.fee, 0);
  const payers = [...per.values()].filter((x) => x.n > 0).length;

  // العملاء الجدد في آخر 12 شهراً
  const months = Array.from({ length: 12 }, (_, k) => { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + k, 1)); return [d.getUTCFullYear(), d.getUTCMonth()] as const; });
  const perMonth = months.map(([y, m]) => clients.filter((c) => c.createdAt.getUTCFullYear() === y && c.createdAt.getUTCMonth() === m).length);
  const maxM = Math.max(1, ...perMonth);

  const groupBy = (keyOf: (c: (typeof clients)[number]) => string | null, fallback: string) => {
    const m = new Map<string, { n: number; buying: number; fee: number }>();
    for (const c of clients) {
      const k = keyOf(c) ?? fallback; const x = m.get(k) ?? { n: 0, buying: 0, fee: 0 };
      x.n++; const p = per.get(c.id); if (p?.n) { x.buying++; x.fee += p.fee; } m.set(k, x);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  };
  const sources = groupBy((c) => c.source, "غير محدد").slice(0, 10).map(([k, x]) => ({ key: k, label: k, n: x.n, extra: `${Math.round((x.buying / x.n) * 100)}% تعاملوا${money && x.fee ? ` · ${formatSAR(x.fee)}` : ""}` }));
  const cities = groupBy((c) => c.city, "غير محدد").slice(0, 10).map(([k, x]) => ({ key: k, label: k, n: x.n }));
  const managers = groupBy((c) => c.accountManager?.name ?? null, "بدون مسؤول").map(([k, x]) => ({ key: k, label: k, n: x.n, extra: `${x.buying} تعاملوا خلال سنة${money && x.fee ? ` · ${formatSAR(x.fee)}` : ""}` }));
  const tagCount = new Map<string, number>(); for (const c of clients) for (const t of c.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const nit = new Map<string, number>(); for (const co of companies) nit.set(co.nitaqat ?? "غير مصنّف", (nit.get(co.nitaqat ?? "غير مصنّف") ?? 0) + 1);
  const refs = new Map<string, number>(); for (const c of clients) if (c.referredById) refs.set(c.referredById, (refs.get(c.referredById) ?? 0) + 1);
  const name = new Map(clients.map((c) => [c.id, c.name]));
  const top = [...per.entries()].sort((a, b) => (money ? b[1].fee - a[1].fee : b[1].n - a[1].n)).slice(0, 10);

  const regionCounts: Partial<Record<RegionKey, number>> = {};
  let noRegion = 0;
  for (const c of clients) {
    const r = regionOfCity(c.city);
    if (r) regionCounts[r] = (regionCounts[r] ?? 0) + 1; else noRegion++;
  }
  return (
    <div className="space-y-6">
      <PageHeader title="تحليلات العملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "التحليلات" }]}
        actions={<Link href="/clients/lost" className="btn-secondary !py-1.5">المتوقفون والاسترجاع</Link>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="إجمالي العملاء" value={clients.length} icon={Users} hint={`${clients.filter((c) => c.status === "LEAD").length} محتمل`} />
        <Kpi label="جدد هذا الشهر" value={newThisMonth} icon={UserPlus} tone="text-sky-300" />
        <Kpi label="نشطون فعلياً" value={activeIds.size} icon={Activity} tone="text-emerald-300" hint="معاملة خلال 90 يوماً" />
        <Kpi label="خاملون" value={dormant} icon={Moon} tone={dormant ? "text-amber-300" : "text-white"} hint="بلا معاملة منذ 6 أشهر" />
        <Kpi label="لديهم عقد سارٍ" value={withContract.size} icon={FileSignature} hint={clients.length ? `${Math.round((withContract.size / clients.length) * 100)}% من العملاء` : undefined} />
        {money && <Kpi label="متوسط أتعاب العميل (ر.س)" value={payers ? new Intl.NumberFormat("en-US").format(Math.round(totalFee / payers)) : "—"} icon={Wallet} tone="text-gold-300" hint="آخر 12 شهراً" />}
      </div>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">العملاء الجدد شهرياً (آخر 12 شهراً)</h2>
        <div className="flex h-40 items-end gap-1.5">
          {perMonth.map((n, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[11px] text-neutral-500">{n || ""}</span>
              <div className="w-full rounded-t-md bg-gold-500" style={{ height: `${(n / maxM) * 100}%`, minHeight: n ? 4 : 1, opacity: n ? 1 : 0.25 }} />
              <span className="text-[10px] text-neutral-500">{GREGORIAN_MONTHS[months[i][1]].slice(0, 3)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">توزيع العملاء على مناطق المملكة</h2>
          <span className="text-xs text-neutral-500">حسب مدينة العميل{noRegion ? ` — ${noRegion} بلا مدينة معروفة` : ""}</span>
        </div>
        <SaudiTileMap counts={regionCounts} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <BarList title={money ? "أعلى 10 عملاء بالأتعاب (12 شهراً)" : "أعلى 10 عملاء بعدد المعاملات (12 شهراً)"} color="bg-emerald-500"
          rows={top.map(([id, x]) => ({ key: id, label: name.get(id), href: `/clients/directory/${id}`, n: x.n, extra: money ? formatSAR(x.fee) : "معاملة" }))} />
        <BarList title="مصادر العملاء ونسبة من تعامل منهم" rows={sources} />
        <BarList title="العملاء حسب المسؤول" rows={managers} color="bg-sky-500" />
        <BarList title="العملاء حسب المدينة" rows={cities} color="bg-violet-500" />
        <BarList title="الشركات حسب النطاق" rows={[...nit].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, label: <NitaqatBadge value={k} />, n }))} color="bg-teal-500" />
        <BarList title="أكثر العملاء إحالةً لعملاء جدد" empty="لم تُسجّل إحالات بعد — أضف «أحاله إلينا» في بيانات العميل."
          rows={[...refs].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => ({ key: id, label: name.get(id), href: `/clients/directory/${id}`, n, extra: "إحالة" }))} color="bg-rose-500" />
        {tagCount.size > 0 && <BarList title="التصنيفات" rows={[...tagCount].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, n]) => ({ key: t, label: `# ${t}`, href: `/clients/directory?tag=${encodeURIComponent(t)}`, n }))} color="bg-amber-500" />}
      </div>
    </div>
  );
}
