// اتفاقية مستوى الخدمة: سياسة كل تصنيف + تقرير الالتزام الشهري بالمواعيد لكل عميل
import Link from "next/link";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import type { ServiceTier } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import TierBadge from "@/components/clients/TierBadge";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { PCT_LIMITS, TIERS, TIER_LABELS, getSlaPolicy, lateDays, metDue, monthRange } from "@/lib/client-sla";
import { currentMonthKey } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { overdueWhere } from "@/lib/tx-workflow";
import { saveSlaPolicyAction } from "../sla-actions";

export const metadata = { title: "اتفاقية مستوى الخدمة" };

type Row = { id: string; name: string; tier: ServiceTier; closed: number; onTime: number; lateSum: number; overdueNow: number };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

function Met({ value, target }: { value: number | null; target: number }) {
  if (value == null) return <span className="text-neutral-400">—</span>;
  const ok = value >= target;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${ok ? "text-emerald-700" : "text-rose-700"}`}>
      {ok ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
      <span className="nx-num">{value}%</span>
      <span className="sr-only">{ok ? "ملتزم" : "دون المستهدف"}</span>
    </span>
  );
}

export default async function SlaPage({ searchParams }: { searchParams: Promise<{ m?: string; tier?: string }> }) {
  const user = await requireSection("requests");
  const sp = await searchParams;
  const month = monthRange(sp.m) ? sp.m! : currentMonthKey();
  const { from, to } = monthRange(month)!;
  const tierFilter = (TIERS as readonly string[]).includes(sp.tier ?? "") ? (sp.tier as ServiceTier) : null;
  const vis = visibleTxWhere(user);
  const clientWhere = tierFilter ? { company: { client: { tier: tierFilter } } } : {};
  const clientSel = { company: { select: { client: { select: { id: true, name: true, tier: true } } } } };

  const [policy, done, overdue, tierCounts] = await Promise.all([
    getSlaPolicy(db),
    db.transaction.findMany({
      where: { AND: [vis, clientWhere, { stage: { kind: "DONE" }, stageChangedAt: { gte: from, lt: to }, dueDate: { not: null } }] },
      select: { dueDate: true, stageChangedAt: true, ...clientSel },
      take: 10000,
    }),
    db.transaction.findMany({ where: { AND: [vis, clientWhere, overdueWhere()] }, select: clientSel, take: 10000 }),
    db.client.groupBy({ by: ["tier"], where: { archivedAt: null }, _count: true }),
  ]);

  const rows = new Map<string, Row>();
  const rowOf = (c: { id: string; name: string; tier: ServiceTier }) => {
    let r = rows.get(c.id);
    if (!r) rows.set(c.id, (r = { ...c, closed: 0, onTime: 0, lateSum: 0, overdueNow: 0 }));
    return r;
  };
  for (const t of done) {
    const r = rowOf(t.company.client);
    r.closed++;
    if (metDue(t.dueDate!, t.stageChangedAt)) r.onTime++;
    else r.lateSum += lateDays(t.dueDate!, t.stageChangedAt);
  }
  for (const t of overdue) rowOf(t.company.client).overdueNow++;

  const order = { GOLD: 0, SILVER: 1, STANDARD: 2 } as const;
  const list = [...rows.values()].sort((a, b) =>
    order[a.tier] - order[b.tier] || (pct(a.onTime, a.closed) ?? 101) - (pct(b.onTime, b.closed) ?? 101) || b.overdueNow - a.overdueNow);
  const summary = TIERS.map((t) => {
    const rs = list.filter((r) => r.tier === t);
    const closed = rs.reduce((s, r) => s + r.closed, 0), onTime = rs.reduce((s, r) => s + r.onTime, 0);
    return {
      tier: t, clients: tierCounts.find((c) => c.tier === t)?._count ?? 0, closed, onTime,
      rate: pct(onTime, closed), overdueNow: rs.reduce((s, r) => s + r.overdueNow, 0),
      below: rs.filter((r) => r.closed && (pct(r.onTime, r.closed) ?? 100) < policy[t].target).length,
    };
  });
  const manage = can(user, "requests", "MANAGE");
  const q = (p: Record<string, string | null>) => {
    const s = new URLSearchParams({ m: month, ...(tierFilter ? { tier: tierFilter } : {}) });
    for (const [k, v] of Object.entries(p)) if (v) s.set(k, v); else s.delete(k);
    return `/requests/sla?${s}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="اتفاقية مستوى الخدمة"
        subtitle={`التزام المواعيد لشهر ${monthLabel(month)} حسب تصنيف العميل (ذهبي / فضي / عادي)`}
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "اتفاقية مستوى الخدمة" }]}
      />

      <form method="get" className="card flex flex-wrap items-end gap-3 p-4">
        <div className="text-sm">
          <span className="mb-1 block font-semibold text-neutral-700">الشهر</span>
          <MonthField name="m" defaultValue={month} />
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-semibold text-neutral-700">التصنيف</span>
          <select name="tier" defaultValue={tierFilter ?? ""} className="input">
            <option value="">كل التصنيفات</option>
            {TIERS.map((t) => <option key={t} value={t}>{TIER_LABELS[t]}</option>)}
          </select>
        </label>
        <button className="btn-secondary">عرض</button>
      </form>

      <div className="grid gap-3 md:grid-cols-3">
        {summary.filter((s) => !tierFilter || s.tier === tierFilter).map((s) => (
          <div key={s.tier} className="card space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <TierBadge tier={s.tier} />
              <span className="text-xs text-neutral-500"><span className="nx-num">{s.clients}</span> عميل</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="stat-value text-2xl text-navy-900">{s.rate == null ? "—" : `${s.rate}%`}</span>
              <span className="text-sm text-neutral-600">في الموعد</span>
            </div>
            <p className="text-xs text-neutral-600">
              المستهدف {policy[s.tier].target}% · {s.rate == null ? "لا معاملات منجزة بموعد هذا الشهر" : <Met value={s.rate} target={policy[s.tier].target} />}
            </p>
            <dl className="grid grid-cols-3 gap-2 border-t border-neutral-100 pt-2 text-center text-xs">
              <div><dt className="text-neutral-500">أُنجزت</dt><dd className="nx-num font-semibold text-neutral-800">{s.closed}</dd></div>
              <div><dt className="text-neutral-500">متأخرة الآن</dt><dd className={`nx-num font-semibold ${s.overdueNow ? "text-rose-700" : "text-neutral-800"}`}>{s.overdueNow}</dd></div>
              <div><dt className="text-neutral-500">دون المستهدف</dt><dd className={`nx-num font-semibold ${s.below ? "text-rose-700" : "text-neutral-800"}`}>{s.below} عميل</dd></div>
            </dl>
          </div>
        ))}
      </div>

      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-3">
          <h2 className="font-bold text-navy-900">الالتزام لكل عميل</h2>
          <p className="text-xs text-neutral-500">«في الموعد»: أُنجزت في يوم موعدها المستهدف أو قبله · أيام انتظار العميل لا تُحتسب</p>
        </header>
        {list.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-500">لا توجد معاملات منجزة بموعد مستهدف في {monthLabel(month)}، ولا متأخرات حالية.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-2 text-start">العميل</th>
                  <th className="px-4 py-2 text-start">التصنيف</th>
                  <th className="px-4 py-2 text-center">أُنجزت</th>
                  <th className="px-4 py-2 text-center">في الموعد</th>
                  <th className="px-4 py-2 text-center">النسبة</th>
                  <th className="px-4 py-2 text-center">متوسط التأخير</th>
                  <th className="px-4 py-2 text-center">متأخرة الآن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {list.map((r) => {
                  const late = r.closed - r.onTime;
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-2"><Link href={`/clients/directory/${r.id}`} prefetch={false} className="link font-semibold">{r.name}</Link></td>
                      <td className="px-4 py-2"><Link href={q({ tier: r.tier })} prefetch={false}><TierBadge tier={r.tier} short /></Link></td>
                      <td className="nx-num px-4 py-2 text-center">{r.closed}</td>
                      <td className="nx-num px-4 py-2 text-center">{r.onTime}</td>
                      <td className="px-4 py-2 text-center"><Met value={pct(r.onTime, r.closed)} target={policy[r.tier].target} /></td>
                      <td className="px-4 py-2 text-center text-neutral-700">{late ? <><span className="nx-num">{Math.round((r.lateSum / late) * 10) / 10}</span> يوم</> : "—"}</td>
                      <td className="px-4 py-2 text-center">
                        {r.overdueNow ? <Link href={`/requests/all?client=${r.id}&status=overdue`} prefetch={false} className="nx-num font-semibold text-rose-700 hover:underline">{r.overdueNow}</Link> : <span className="text-neutral-400">0</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="font-bold text-navy-900">سياسة كل تصنيف</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-600">
              <tr>
                <th className="py-1.5 text-start">التصنيف</th>
                <th className="py-1.5 text-center">الموعد المستهدف</th>
                <th className="py-1.5 text-center">حدود التصعيد</th>
                <th className="py-1.5 text-center">الالتزام المستهدف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {TIERS.map((t) => (
                <tr key={t}>
                  <td className="py-2"><TierBadge tier={t} short /></td>
                  <td className="py-2 text-center"><span className="nx-num">{policy[t].duePct}%</span> من المدة المعيارية</td>
                  <td className="py-2 text-center"><span className="nx-num">{policy[t].escalatePct}%</span> من المهلة المعتادة</td>
                  <td className="nx-num py-2 text-center">{policy[t].target}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-neutral-500">
          مثال: خدمة مدتها المعيارية 10 أيام تُعطى للعميل الذهبي موعداً بعد {Math.max(1, Math.round(10 * policy.GOLD.duePct / 100))} أيام،
          ومرحلة مهلتها 4 أيام يُصعَّد تعثرها بعد {Math.max(1, Math.ceil(4 * policy.GOLD.escalatePct / 100))} يوم.
          يُحدَّد تصنيف العميل من «تعديل بيانات العميل».
        </p>
        {manage && (
          <Collapsible label="تعديل السياسة">
            <ActionForm action={saveSlaPolicyAction} submitLabel="حفظ السياسة" resetOnSuccess={false}>
              <div className="grid gap-4 md:grid-cols-3">
                {TIERS.map((t) => (
                  <fieldset key={t} className="space-y-2 rounded-xl border border-neutral-200 p-3">
                    <legend className="px-1"><TierBadge tier={t} short /></legend>
                    {([
                      ["duePct", "الموعد (% من المدة المعيارية)"],
                      ["escalatePct", "التصعيد (% من المهلة)"],
                      ["target", "الالتزام المستهدف %"],
                    ] as const).map(([k, l]) => (
                      <label key={k} className="block text-sm">
                        <span className="mb-1 block text-neutral-700">{l}</span>
                        <input name={`${t}.${k}`} type="number" min={PCT_LIMITS[k][0]} max={PCT_LIMITS[k][1]} step={1} defaultValue={policy[t][k]} className="input" dir="ltr" required />
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
            </ActionForm>
          </Collapsible>
        )}
      </section>
    </div>
  );
}
