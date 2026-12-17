// توقع الإيرادات: 12 شهراً قادماً من العقود والتجديدات والصفقات وإيراد المعاملات المعتاد، بثلاثة سيناريوهات ومقارنة بالمستهدف
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarRange, Gauge, Target, TrendingUp } from "lucide-react";
import ForecastChart, { type ChartCol } from "@/components/forecast/ForecastChart";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { canSeeExecutive } from "@/lib/executive";
import { formatDate, formatSAR } from "@/lib/format";
import { GAP_LABELS, GAP_STYLES, PART_COLORS, PART_HINTS, PART_LABELS, PART_ORDER, SCENARIO_LABELS, accuracyPct, targetGap } from "@/lib/forecast";
import { forecastAccuracy, revenueForecast } from "@/lib/forecast-server";
import { dealCode } from "@/lib/deals";
import { countText } from "@/lib/hr";
import { riyadhToday, monthLabel } from "@/lib/time";
import { saveSettings, takeSnapshot } from "./actions";

export const metadata = { title: "توقع الإيرادات" };
export const dynamic = "force-dynamic";

const short = (m: string) => monthLabel(m).replace(/ (\d{2})(\d{2})$/, " $2");
const sum = (a: number[]) => Math.round(a.reduce((s, v) => s + v, 0) * 100) / 100;
const sar = (v: number) => formatSAR(Math.round(v)).replace(/\.00(?=\D*$)/, "");
const pct = (v: number) => `${Math.round(v * 100)}%`;
const SOURCE = { manual: "محددة يدوياً", history: "من تاريخ العقود", default: "افتراضية (لا يكفي التاريخ)" } as const;

export default async function ForecastPage() {
  const user = await requireUser();
  if (!(await canSeeExecutive(user))) redirect("/");
  const today = riyadhToday();
  const [f, acc] = await Promise.all([revenueForecast(today), forecastAccuracy(today)]);
  const cur = f.months[0];
  const gap = targetGap(cur.base, cur.target);
  const q = f.months.slice(1, 4), y = f.months;
  const a = f.assumptions;

  const cols: ChartCol[] = [
    ...f.past.map((p) => ({ m: p.m, label: short(p.m), past: true, parts: { actual: p.actual, contracted: 0, renewals: 0, pipeline: 0, runRate: 0 }, total: Math.max(0, p.actual), target: p.target })),
    ...f.months.map((x) => ({ m: x.m, label: short(x.m), past: false, parts: x.parts, total: x.base, low: x.low, high: x.high, target: x.target })),
  ];
  const scored = acc.filter((r) => r.base !== null).map((r) => accuracyPct(r.base!, r.actual)).filter((v): v is number => v !== null);
  const avgAcc = scored.length ? Math.round(scored.reduce((s, v) => s + v, 0) / scored.length) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="توقع الإيرادات" subtitle="الإيراد المتوقع قبل الضريبة لـ12 شهراً: المؤكد من العقود، والتجديدات، والصفقات المرجّحة، وإيراد المعاملات المعتاد"
        crumbs={[{ label: "الإدارة التنفيذية", href: "/executive" }, { label: "توقع الإيرادات" }]}
        actions={<ActionForm action={takeSnapshot} submitLabel="حفظ لقطة الآن" resetOnSuccess={false}><span /></ActionForm>} />

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={`توقع ${monthLabel(cur.m)}`} value={sar(cur.base)} hint={`المحقق حتى الآن ${sar(cur.parts.actual)}`} icon={TrendingUp} />
        <Kpi label="مقابل مستهدف الشهر" value={gap ? `${gap.pct}%` : "—"} hint={gap ? GAP_LABELS[gap.state] : "لم تُحدَّد مستهدفات إيرادات للإدارات"}
          tone={!gap ? "text-white" : gap.state === "below" ? "text-rose-300" : gap.state === "near" ? "text-gold-300" : "text-emerald-300"} icon={Target} />
        <Kpi label="الأشهر الثلاثة التالية" value={sar(sum(q.map((x) => x.base)))} hint={`${sar(sum(q.map((x) => x.low)))} – ${sar(sum(q.map((x) => x.high)))}`} icon={CalendarRange} />
        <Kpi label="12 شهراً" value={sar(sum(y.map((x) => x.base)))} hint={avgAcc !== null ? `دقة التوقعات السابقة ${avgAcc}%` : "الدقة تظهر بعد أول شهر من اللقطات"} icon={Gauge} />
      </div>

      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold">الفعلي والمتوقع</h2>
          <span className="text-xs text-neutral-500">آخر 6 أشهر فعلي، ثم السيناريو الأساسي لـ12 شهراً</span>
        </div>
        <ForecastChart cols={cols} />
      </section>

      <section className="card overflow-hidden">
        <h2 className="p-5 pb-3 text-base font-bold">التفصيل الشهري</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[60rem] text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr><th className="sticky start-0 bg-neutral-50 p-3 text-start">المكوّن</th>{f.months.map((x) => <th key={x.m} className="p-3 text-end font-medium">{short(x.m)}</th>)}<th className="p-3 text-end">الإجمالي</th></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {PART_ORDER.filter((k) => f.months.some((x) => x.parts[k] > 0) || k !== "actual").map((k) => (
                <tr key={k}>
                  <th className="sticky start-0 whitespace-nowrap bg-white p-3 text-start font-normal" title={PART_HINTS[k]}><span className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: PART_COLORS[k] }} />{PART_LABELS[k]}</span></th>
                  {f.months.map((x) => <td key={x.m} className="whitespace-nowrap p-3 text-end tabular-nums">{x.parts[k] ? formatSAR(x.parts[k]) : "—"}</td>)}
                  <td className="p-3 text-end font-semibold tabular-nums">{formatSAR(sum(f.months.map((x) => x.parts[k])))}</td>
                </tr>
              ))}
              {(["base", "low", "high"] as const).map((s) => (
                <tr key={s} className={s === "base" ? "bg-navy-50/40 font-bold" : "text-neutral-500"}>
                  <th className={`sticky start-0 whitespace-nowrap p-3 text-start ${s === "base" ? "bg-navy-50" : "bg-white font-normal"}`}>{s === "base" ? "الإجمالي المتوقع (أساسي)" : `سيناريو ${SCENARIO_LABELS[s]}`}</th>
                  {f.months.map((x) => <td key={x.m} className="p-3 text-end tabular-nums">{formatSAR(x[s])}</td>)}
                  <td className="p-3 text-end tabular-nums">{formatSAR(sum(f.months.map((x) => x[s])))}</td>
                </tr>
              ))}
              {f.months.some((x) => x.target) && (
                <tr>
                  <th className="sticky start-0 whitespace-nowrap bg-white p-3 text-start font-normal">مستهدف الإدارات</th>
                  {f.months.map((x) => {
                    const g = targetGap(x.base, x.target);
                    return <td key={x.m} className="p-3 text-end">{x.target ? <><span className="block tabular-nums">{formatSAR(x.target)}</span>{g && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] ring-1 ${GAP_STYLES[g.state]}`}>{g.pct}%</span>}</> : "—"}</td>;
                  })}
                  <td className="p-3 text-end tabular-nums">{formatSAR(sum(f.months.map((x) => x.target ?? 0)))}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">الافتراضات</h2>
          <dl className="space-y-2 text-sm">
            <Row k="إيراد المعاملات المعتاد" v={`${formatSAR(a.runRate)} شهرياً`} note={`متوسط مرجّح لآخر ${a.runRateWindow.length} أشهر (${short(a.runRateWindow[0])} – ${short(a.runRateWindow[a.runRateWindow.length - 1])})، دون إيراد العقود والصفقات المكسوبة`} />
            <Row k="الموسمية" v={!a.seasonality ? "متوقفة" : a.seasonActive ? "مفعّلة" : "لا يكفي التاريخ"} note={a.seasonActive ? "معامل كل شهر من إيراده في السنة الماضية (بين 0.7 و1.3)" : "تحتاج 12 شهراً كاملة من الفواتير"} />
            <Row k="نسبة تجديد العقود" v={pct(a.renewalRate)} note={`${SOURCE[a.renewalRateSource]}${a.histRenewalRate !== null ? ` — التاريخية ${pct(a.histRenewalRate)} من ${countText(a.endedSample, ["عقد واحد", "عقدين", "عقود", "عقداً"])}` : ""}`} />
            <Row k="احتمال كسب الصفقات" v="حسب المرحلة" note={`جديدة 10% · تواصل 25% · عرض سعر 50% · تفاوض 75%${a.winRate !== null ? ` — نسبة الكسب الفعلية آخر 12 شهراً ${a.winRate}% من ${countText(a.closedSample, ["صفقة واحدة", "صفقتين", "صفقات", "صفقة"])}` : ""}`} />
            <Row k="الشهر الحالي" v={`مضى ${pct(a.elapsed)}`} note="المحقق فعلاً + المتبقي من إيراد المعاملات المعتاد + ما لم يُفوتر من العقود" />
            <Row k="السيناريوهات" v="متحفظ / متفائل" note="المتحفظ: تجديدات ×0.7، صفقات ×0.5، معاملات ×0.85. المتفائل: تجديدات ×1.2، صفقات ×1.4 (دون تجاوز قيمتها الكاملة)، معاملات ×1.15" />
          </dl>
          <div className="mt-4">
            <Collapsible label="تعديل الافتراضات">
              <ActionForm action={saveSettings} submitLabel="حفظ الافتراضات" resetOnSuccess={false} className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span className="block text-xs text-neutral-500">نافذة متوسط المعاملات</span>
                  <select name="runRateMonths" defaultValue={String(f.settings.runRateMonths)} className="input w-full">
                    <option value="3">آخر 3 أشهر</option><option value="6">آخر 6 أشهر</option><option value="12">آخر 12 شهراً</option>
                  </select>
                </label>
                <label className="space-y-1 text-sm"><span className="block text-xs text-neutral-500">نسبة التجديد % (فارغة = من التاريخ)</span>
                  <input name="renewalRate" inputMode="decimal" defaultValue={f.settings.renewalRate === null ? "" : String(Math.round(f.settings.renewalRate * 100))} className="input w-full" placeholder="تلقائية" />
                </label>
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="seasonality" defaultChecked={f.settings.seasonality} /> تطبيق الموسمية عند توفر 12 شهراً من التاريخ</label>
              </ActionForm>
            </Collapsible>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-1 text-base font-bold">دقة التوقعات السابقة</h2>
          <p className="mb-3 text-xs text-neutral-500">تُحفظ لقطة للتوقع تلقائياً أول كل شهر، ثم تُقارن بالإيراد الفعلي.</p>
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-500"><tr><th className="py-2 text-start">الشهر</th><th className="py-2 text-end">المتوقع</th><th className="py-2 text-end">الفعلي</th><th className="py-2 text-end">الدقة</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {acc.map((r) => {
                const d = r.base !== null ? accuracyPct(r.base, r.actual) : null;
                const inRange = r.low !== null && r.high !== null && r.actual >= r.low && r.actual <= r.high;
                return (
                  <tr key={r.m}>
                    <td className="py-2">{monthLabel(r.m)}{r.madeOn && <span className="block text-[11px] text-neutral-400">لقطة {formatDate(r.madeOn)}</span>}</td>
                    <td className="py-2 text-end tabular-nums">{r.base !== null ? formatSAR(r.base) : "—"}</td>
                    <td className="py-2 text-end tabular-nums">{formatSAR(r.actual)}</td>
                    <td className="py-2 text-end">{d !== null ? <span className={d >= 85 ? "text-emerald-700" : d >= 70 ? "text-amber-700" : "text-rose-700"}>{d}%{inRange ? " · ضمن النطاق" : ""}</span> : <span className="text-neutral-400">لا لقطة</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Detail title="الصفقات المرجّحة" empty="لا صفقات مفتوحة بقيمة" href="/clients/pipeline">
          {f.details.deals.slice(0, 10).map((d) => (
            <li key={d.id} className="flex items-start justify-between gap-2 py-2">
              <span className="min-w-0"><Link href={`/clients/pipeline/${d.id}`} prefetch={false} className="link block truncate">{dealCode(d.number)} · {d.title}</Link><span className="text-xs text-neutral-500">{d.client} · {d.stage} {pct(d.prob)} · {d.inRange ? short(d.m) : "خارج المدى"}</span></span>
              <span className="shrink-0 text-end tabular-nums"><b className="block">{formatSAR(d.weighted)}</b><span className="text-[11px] text-neutral-400">من {formatSAR(d.value)}</span></span>
            </li>
          ))}
        </Detail>
        <Detail title="عقود تنتهي دون تجديد تلقائي" empty="لا عقود تنتهي خلال المدى" href="/clients/contracts">
          {f.details.renewals.slice(0, 10).map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 py-2">
              <span className="min-w-0"><Link href={`/clients/contracts/${r.id}`} prefetch={false} className="link block truncate">{r.title}</Link><span className="text-xs text-neutral-500">{r.client} · ينتهي {formatDate(r.endDate)}</span></span>
              <span className="shrink-0 text-end tabular-nums"><b className="block">{formatSAR(r.expected)}</b><span className="text-[11px] text-neutral-400">من {formatSAR(r.value)}</span></span>
            </li>
          ))}
        </Detail>
        <Detail title="أكبر العقود والباقات المؤكدة" empty="لا عقود أو باقات سارية" href="/clients/contracts">
          {f.details.contracts.slice(0, 10).map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-2 py-2">
              <span className="min-w-0"><Link href={`/clients/contracts/${c.id}`} prefetch={false} className="link block truncate">{c.title}</Link><span className="text-xs text-neutral-500">{c.client} · {c.type === "MONTHLY" ? "باقة شهرية" : "عقد سنوي"}</span></span>
              <b className="shrink-0 tabular-nums">{formatSAR(c.total)}</b>
            </li>
          ))}
        </Detail>
      </div>
      <p className="text-xs text-neutral-500">التوقع تقدير لمساعدة القرار وليس قيداً محاسبياً؛ المبالغ قبل ضريبة القيمة المضافة. للتدفق النقدي (التحصيل والصرف) راجع <Link href="/accounts/cashflow" prefetch={false} className="link">التدفق النقدي المتوقع</Link>.</p>
    </div>
  );
}

function Row({ k, v, note }: { k: string; v: string; note?: string }) {
  return (
    <div className="rounded-lg bg-neutral-50 px-3 py-2 ring-1 ring-neutral-100">
      <div className="flex items-baseline justify-between gap-2"><dt className="text-neutral-600">{k}</dt><dd className="font-semibold">{v}</dd></div>
      {note && <p className="mt-0.5 text-[11px] text-neutral-500">{note}</p>}
    </div>
  );
}

function Detail({ title, empty, href, children }: { title: string; empty: string; href: string; children: React.ReactNode[] }) {
  return (
    <section className="card p-5">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-base font-bold">{title}</h2><Link href={href} prefetch={false} className="link text-xs">الكل</Link></div>
      {children.length ? <ul className="divide-y divide-neutral-100 text-sm">{children}</ul> : <p className="text-sm text-neutral-500">{empty}</p>}
    </section>
  );
}
