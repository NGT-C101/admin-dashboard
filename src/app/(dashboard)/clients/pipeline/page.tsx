import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Briefcase, Clock, Percent, Plus, Scale, Trophy } from "lucide-react";
import PipelineBoard from "@/components/clients/PipelineBoard";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import Tabs from "@/components/ui/Tabs";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEAL_STAGE_LABELS, DEAL_STAGE_STYLES, OPEN_STAGES, STAGE_PROBABILITY, dealCode } from "@/lib/deals";
import { formatDate, formatSAR } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";

export const metadata = { title: "مسار المبيعات" };
type SP = { tab?: string; q?: string; mine?: string; p?: string };
const int = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const PERIODS: [string, string, number][] = [["30", "30 يوماً", 30], ["90", "90 يوماً", 90], ["365", "سنة", 365]];

export default async function PipelinePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const tab = ["board", "closed", "stats"].includes(sp.tab ?? "") ? sp.tab! : "board";
  const q = sp.q?.trim();
  const mine = sp.mine === "1";
  const period = PERIODS.find(([k]) => k === sp.p) ?? PERIODS[1];
  const today = riyadhToday();
  const since = new Date(today.getTime() - period[2] * DAY_MS);
  const ar = await arLookup(q, ["Deal", "Client"]);
  const where: Prisma.DealWhereInput = {
    ...(mine ? { ownerId: user.id } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, ...arIn(ar, "Deal", "id"), { client: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Client", "clientId")] } : {}),
  };
  const [open, closed] = await Promise.all([
    db.deal.findMany({ where: { ...where, stage: { in: [...OPEN_STAGES] } }, include: { client: { select: { name: true } }, owner: { select: { name: true } } }, orderBy: [{ nextStepAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] }),
    db.deal.findMany({ where: { ...where, stage: { in: ["WON", "LOST"] }, closedAt: { gte: since } }, include: { client: { select: { name: true } }, owner: { select: { name: true } } }, orderBy: { closedAt: "desc" } }),
  ]);
  const v = (d: { value: Prisma.Decimal | null }) => Number(d.value ?? 0);
  const pipelineValue = open.reduce((n, d) => n + v(d), 0);
  const weighted = open.reduce((n, d) => n + v(d) * STAGE_PROBABILITY[d.stage], 0);
  const won = closed.filter((d) => d.stage === "WON"), lost = closed.filter((d) => d.stage === "LOST");
  const winRate = closed.length ? Math.round((won.length / closed.length) * 100) : null;
  const avgDays = won.length ? Math.round(won.reduce((n, d) => n + (d.closedAt!.getTime() - d.createdAt.getTime()) / DAY_MS, 0) / won.length) : null;
  const canEdit = can(user, "clients", "EDIT");
  const href = (o: Partial<SP>) => {
    const u = new URLSearchParams(Object.entries({ tab, q, mine: mine ? "1" : undefined, p: period[0], ...o }).filter(([, x]) => x) as [string, string][]);
    return `/clients/pipeline?${u}`;
  };
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="مسار المبيعات" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "مسار المبيعات" }]}
        actions={canEdit ? <Link href="/clients/pipeline/new" className="btn-primary"><Plus size={16} /> صفقة جديدة</Link> : undefined} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="صفقات مفتوحة" value={open.length} icon={Briefcase} />
        <Kpi label="قيمة المسار (ر.س)" value={int(pipelineValue)} icon={Scale} hint="مجموع القيم المتوقعة" />
        <Kpi label="القيمة المرجّحة (ر.س)" value={int(weighted)} icon={Percent} tone="text-gold-300" hint="القيمة × احتمال كل مرحلة" />
        <Kpi label={`نسبة الكسب (${period[1]})`} value={winRate == null ? "—" : `${winRate}%`} icon={Trophy} tone="text-emerald-300" hint={`${won.length} مكسوبة · ${lost.length} خاسرة`} />
        <Kpi label="متوسط مدة الإغلاق" value={avgDays == null ? "—" : `${avgDays} يوماً`} icon={Clock} hint="من التسجيل حتى الكسب" />
      </div>
      <Tabs base="/clients/pipeline" current={tab} tabs={[
        { key: "board", label: "لوحة الصفقات", count: open.length },
        { key: "closed", label: "المغلقة", count: closed.length },
        { key: "stats", label: "التحليلات" },
      ]} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ mine: mine ? undefined : "1" })} className={chip(mine)}>صفقاتي فقط</Link>
        {tab !== "board" && PERIODS.map(([k, l]) => <Link key={k} href={href({ p: k })} className={chip(period[0] === k)}>آخر {l}</Link>)}
      </div>
      <SearchBox placeholder="عنوان الصفقة أو اسم العميل" defaultValue={q}>
        <input type="hidden" name="tab" value={tab} />{mine && <input type="hidden" name="mine" value="1" />}<input type="hidden" name="p" value={period[0]} />
      </SearchBox>

      {tab === "board" && (
        <PipelineBoard canEdit={canEdit} deals={open.map((d) => ({
          id: d.id, number: d.number, title: d.title, stage: d.stage, client: d.client.name, value: d.value == null ? null : Number(d.value),
          owner: d.owner?.name ?? null, nextStep: d.nextStep, nextStepAt: d.nextStepAt ? formatDate(d.nextStepAt) : null,
          stageDays: Math.floor((Date.now() - d.stageChangedAt.getTime()) / DAY_MS), overdue: !!d.nextStepAt && d.nextStepAt < today,
        }))} />
      )}

      {tab === "closed" && (
        <div className="card overflow-x-auto p-0">
          {closed.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد صفقات مغلقة في هذه الفترة.</p> : (
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-500"><tr><th className="p-3 text-start">الصفقة</th><th className="p-3 text-start">العميل</th><th className="p-3 text-start">النتيجة</th><th className="p-3 text-start">القيمة</th><th className="p-3 text-start">المسؤول</th><th className="p-3 text-start">الإغلاق</th></tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {closed.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3"><Link href={`/clients/pipeline/${d.id}`} className="link font-semibold">{d.title}</Link><div dir="ltr" className="text-right text-[11px] text-neutral-400">{dealCode(d.number)}</div></td>
                    <td className="p-3">{d.client.name}</td>
                    <td className="p-3"><Badge className={DEAL_STAGE_STYLES[d.stage]}>{DEAL_STAGE_LABELS[d.stage]}</Badge>{d.lostReason && <div className="mt-1 text-xs text-neutral-500">{d.lostReason}</div>}</td>
                    <td className="p-3 whitespace-nowrap">{d.value == null ? "—" : formatSAR(d.value)}</td>
                    <td className="p-3">{d.owner?.name ?? "—"}</td>
                    <td className="p-3 whitespace-nowrap">{formatDate(d.closedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "stats" && <Stats />}
    </div>
  );

  function Stats() {
    type Row = { key: string; total: number; won: number; wonValue: number; openCount: number; openValue: number };
    const group = (keyOf: (d: (typeof open)[number]) => string) => {
      const m = new Map<string, Row>();
      const get = (k: string) => m.get(k) ?? (m.set(k, { key: k, total: 0, won: 0, wonValue: 0, openCount: 0, openValue: 0 }), m.get(k)!);
      for (const d of closed) { const r = get(keyOf(d)); r.total++; if (d.stage === "WON") { r.won++; r.wonValue += v(d); } }
      for (const d of open) { const r = get(keyOf(d)); r.openCount++; r.openValue += v(d); }
      return [...m.values()].sort((a, b) => b.wonValue - a.wonValue || b.openValue - a.openValue);
    };
    const reasons = new Map<string, number>();
    for (const d of lost) { const r = (d.lostReason ?? "غير محدد").split(" — ")[0]; reasons.set(r, (reasons.get(r) ?? 0) + 1); }
    const funnel = OPEN_STAGES.map((s) => ({ s, n: open.filter((d) => d.stage === s).length, v: open.filter((d) => d.stage === s).reduce((n, d) => n + v(d), 0) }));
    const maxN = Math.max(1, ...funnel.map((f) => f.n));
    const Table = ({ title, rows }: { title: string; rows: Row[] }) => (
      <section className="card overflow-x-auto p-0">
        <h2 className="border-b border-neutral-100 p-4 font-semibold">{title}</h2>
        {rows.length === 0 ? <p className="p-4 text-sm text-neutral-500">لا توجد بيانات.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500"><tr><th className="p-3 text-start" /><th className="p-3 text-start">مفتوحة</th><th className="p-3 text-start">أُغلقت</th><th className="p-3 text-start">نسبة الكسب</th><th className="p-3 text-start">قيمة المكسوب</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="p-3 font-medium">{r.key}</td>
                  <td className="p-3 whitespace-nowrap">{r.openCount}{r.openValue > 0 && <span className="text-xs text-neutral-500"> · {formatSAR(r.openValue)}</span>}</td>
                  <td className="p-3">{r.total}</td>
                  <td className="p-3">{r.total ? `${Math.round((r.won / r.total) * 100)}%` : "—"}</td>
                  <td className="p-3 whitespace-nowrap font-semibold text-emerald-700">{r.wonValue ? formatSAR(r.wonValue) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    );
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4 space-y-3">
          <h2 className="font-semibold">قمع المراحل الحالية</h2>
          {funnel.map((f) => (
            <div key={f.s} className="space-y-1">
              <div className="flex text-xs"><span>{DEAL_STAGE_LABELS[f.s]}</span><span className="ms-auto text-neutral-500">{f.n} صفقة{f.v > 0 && ` · ${formatSAR(f.v)}`}</span></div>
              <div className="h-3 rounded-full bg-neutral-100"><div className="h-full rounded-full bg-gold-500" style={{ width: `${(f.n / maxN) * 100}%` }} /></div>
            </div>
          ))}
        </section>
        <section className="card p-4 space-y-3">
          <h2 className="font-semibold">أسباب الخسارة (آخر {period[1]})</h2>
          {reasons.size === 0 ? <p className="text-sm text-neutral-500">لا توجد صفقات خاسرة ✅</p> : [...reasons].sort((a, b) => b[1] - a[1]).map(([r, n]) => (
            <div key={r} className="space-y-1">
              <div className="flex text-xs"><span>{r}</span><span className="ms-auto text-neutral-500">{n}</span></div>
              <div className="h-3 rounded-full bg-neutral-100"><div className="h-full rounded-full bg-rose-500" style={{ width: `${(n / lost.length) * 100}%` }} /></div>
            </div>
          ))}
        </section>
        <Table title="حسب المصدر" rows={group((d) => d.source ?? "غير محدد")} />
        <Table title="حسب المسؤول" rows={group((d) => d.owner?.name ?? "بدون مسؤول")} />
      </div>
    );
  }
}
