// لوحة الخدمات: مقارنة كل الخدمات بالحجم والالتزام بالمدة والربحية، مع اقتراح المدة المعيارية والسعر من الواقع
import Link from "next/link";
import { Clock, Layers, TrendingDown, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import ConfirmForm from "@/components/ui/ConfirmForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { formatSAR } from "@/lib/format";
import { PRICE_STATUS } from "@/lib/service-insights";
import { servicesOverview } from "@/lib/service-insights-server";
import { applyAllSuggestedSla, applySuggestedPrice, applySuggestedSla, saveTargetMargin } from "../../service-insights-actions";

export const metadata = { title: "لوحة الخدمات" };

const SORTS = { revenue: "الإيراد", volume: "عدد المعاملات", ontime: "الأقل التزاماً بالمدة", margin: "الأقل ربحية" } as const;
type SortKey = keyof typeof SORTS;

export default async function ServicesInsightsPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await requireSection("requests");
  const money = can(user, "requests", "EDIT"), manage = can(user, "requests", "MANAGE");
  const sp = await searchParams;
  const sort: SortKey = sp.s && sp.s in SORTS && (money || (sp.s !== "revenue" && sp.s !== "margin")) ? (sp.s as SortKey) : money ? "revenue" : "volume";
  const { rows: all, rate, target } = await servicesOverview(user);
  const rows = all.filter((r) => r.opened || r.done);
  const idle = all.length - rows.length;
  const by: Record<SortKey, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
    revenue: (a, b) => b.revenue - a.revenue,
    volume: (a, b) => b.opened - a.opened,
    ontime: (a, b) => (a.onTime ?? 101) - (b.onTime ?? 101),
    margin: (a, b) => (a.advice.margin ?? 999) - (b.advice.margin ?? 999),
  };
  rows.sort(by[sort]);
  const slaFix = rows.filter((r) => r.sla?.differs);
  const losing = rows.filter((r) => r.advice.status === "loss" || r.advice.status === "thin");
  const revenue = rows.reduce((a, r) => a + r.revenue, 0), profit = rows.reduce((a, r) => a + r.profit, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="لوحة الخدمات" subtitle="آخر 12 شهراً من المعاملات الفعلية"
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مسارات الخدمات", href: "/requests/services" }, { label: "لوحة الخدمات" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Layers} label="خدمات عليها معاملات" value={rows.length} hint={idle ? `${idle} خدمة بلا معاملات` : undefined} />
        <Kpi icon={Clock} label="مدد تحتاج تعديل" value={slaFix.length} hint="المسجّلة بعيدة عن الواقع" />
        {money && <Kpi icon={Wallet} label="إيراد الخدمات" value={`${Math.round(revenue).toLocaleString("en-US")} ر.س`} hint={`صافي ${Math.round(profit).toLocaleString("en-US")} ر.س`} />}
        {money && <Kpi icon={TrendingDown} label="خدمات هامشها ضعيف" value={losing.length} hint={`المستهدف ${target}%`} tone={losing.length ? "text-amber-300" : "text-white"} />}
      </div>

      <div className="card flex flex-wrap items-end gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-neutral-500">ترتيب حسب:</span>
          {(Object.keys(SORTS) as SortKey[]).filter((k) => money || (k !== "revenue" && k !== "margin")).map((k) => (
            <Link key={k} href={`?s=${k}`} prefetch={false} className={`rounded-full px-3 py-1 text-xs font-semibold ${k === sort ? "bg-navy-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}>{SORTS[k]}</Link>
          ))}
        </div>
        {manage && slaFix.length > 0 && (
          <ConfirmForm action={applyAllSuggestedSla} fields={{}} confirm={`اعتماد المدة المقترحة لـ ${slaFix.length} خدمة دفعة واحدة؟ تسري على المعاملات الجديدة فقط.`}
            label={`اعتماد كل المدد المقترحة (${slaFix.length})`} className="btn-secondary ms-auto !px-3 !py-1.5 !text-xs" />
        )}
      </div>

      {manage && (
        <details className="card p-4">
          <summary className="cursor-pointer select-none text-sm font-semibold">إعدادات الحساب <span className="text-xs font-normal text-neutral-500">(الهامش المستهدف {target}% · سعر الساعة {rate ? formatSAR(rate) : "غير مضبوط"})</span></summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <ActionForm action={saveTargetMargin} submitLabel="حفظ">
              <label className="text-xs text-neutral-500">الهامش المستهدف (%)
                <input name="margin" type="number" min={0} max={90} defaultValue={target} className="input mt-1" />
              </label>
            </ActionForm>
            <p className="text-xs text-neutral-500">
              التكلفة = وقت الفريق المسجّل × سعر الساعة + تكاليف الإسناد الخارجي + الرسوم التي دفعها المكتب ولم تُسترد.
              سعر الساعة يُضبط من <Link href="/requests/profitability" prefetch={false} className="link">تقرير الربحية</Link>.
              المدة المقترحة = المدة التي أُنجزت خلالها 80% من المعاملات (5 معاملات منجزة على الأقل).
            </p>
          </div>
        </details>
      )}

      {rows.length === 0 ? <p className="card p-6 text-center text-sm text-neutral-500">لا معاملات على الخدمات خلال آخر 12 شهراً.</p> : (
        <div className="card overflow-x-auto">
          <table className="table text-sm">
            <thead>
              <tr>
                <th>الخدمة</th><th>فُتحت</th><th>أُنجزت</th><th>المدة المسجّلة</th><th>وسيط الفعلي</th><th>في الموعد</th><th>المقترحة</th>
                {money && <><th>الإيراد</th><th>الربحية</th><th>السعر المقترح</th></>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = PRICE_STATUS[r.advice.status];
                return (
                  <tr key={r.id}>
                    <td><Link href={`/requests/library/${r.id}`} prefetch={false} className="link font-medium">{r.name}</Link><div className="text-[11px] text-neutral-500">{r.entity}</div></td>
                    <td className="tabular-nums">{r.opened}</td>
                    <td className="tabular-nums">{r.done}</td>
                    <td className="tabular-nums">{r.slaDays ? `${r.slaDays} يوم` : "—"}</td>
                    <td className="tabular-nums">{r.median != null ? `${r.median} يوم` : "—"}</td>
                    <td className={`tabular-nums ${r.onTime == null ? "" : r.onTime >= 80 ? "text-emerald-700" : r.onTime >= 60 ? "text-amber-700" : "font-semibold text-rose-700"}`}>{r.onTime != null && r.done ? `${r.onTime}%` : "—"}</td>
                    <td>
                      {r.sla?.differs ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="tabular-nums">{r.sla.suggested} يوم</b>
                          {manage && <ConfirmForm action={applySuggestedSla} fields={{ id: r.id }} confirm={`تعديل مدة «${r.name}» إلى ${r.sla.suggested} يوم؟`} label="اعتماد" className="link text-xs" />}
                        </div>
                      ) : <span className="text-xs text-neutral-500">{r.sla ? "مناسبة" : "عينة غير كافية"}</span>}
                    </td>
                    {money && <>
                      <td className="tabular-nums">{formatSAR(r.revenue)}</td>
                      <td><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}{r.advice.margin != null && ` ${r.advice.margin}%`}</span></td>
                      <td>
                        {r.advice.suggested != null ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <b className="tabular-nums">{formatSAR(r.advice.suggested)}</b>
                            {manage && <ConfirmForm action={applySuggestedPrice} fields={{ id: r.id }} confirm={`اعتماد ${formatSAR(r.advice.suggested)} أتعاباً معتادة لـ«${r.name}»؟ تُعبّأ في المعاملات الجديدة فقط.`} label="اعتماد" className="link text-xs" />}
                          </div>
                        ) : <span className="text-xs text-neutral-500">{r.stdFee != null ? `المعتادة ${formatSAR(r.stdFee)}` : "—"}</span>}
                      </td>
                    </>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
