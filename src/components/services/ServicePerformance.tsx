// بطاقة أداء الخدمة (آخر 12 شهراً): الحجم والالتزام والمدة المقترحة والتسعير والموظفون والخطوات
import Link from "next/link";
import ConfirmForm from "@/components/ui/ConfirmForm";
import MonthlyChart from "@/components/MonthlyChart";
import { formatSAR } from "@/lib/format";
import { PRICE_STATUS } from "@/lib/service-insights";
import type { serviceProfile } from "@/lib/service-insights-server";
import { applySuggestedPrice, applySuggestedSla } from "@/app/(dashboard)/requests/service-insights-actions";

type Profile = Awaited<ReturnType<typeof serviceProfile>>;

function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-neutral-100 p-3">
      <div className={`stat-value text-lg ${tone ?? "text-navy-900"}`}>{value}</div>
      <div className="text-xs font-semibold text-neutral-700">{label}</div>
      {hint && <div className="text-[11px] text-neutral-500">{hint}</div>}
    </div>
  );
}

export default function ServicePerformance({ id, p, slaDays, stdFee, money, manage }: {
  id: string; p: Profile; slaDays: number | null; stdFee: number | null; money: boolean; manage: boolean;
}) {
  const m = p.money;
  const st = PRICE_STATUS[m.advice.status];
  const onTimeTone = p.onTime == null ? undefined : p.onTime >= 80 ? "text-emerald-700" : p.onTime >= 60 ? "text-amber-700" : "text-rose-700";
  return (
    <section className="card space-y-5 p-5" aria-labelledby="perf-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="perf-h" className="font-display text-base font-bold text-navy-900">أداء الخدمة — آخر 12 شهراً</h2>
        <Link href="/requests/services/insights" prefetch={false} className="link ms-auto text-xs">مقارنة كل الخدمات</Link>
      </div>

      {p.opened === 0 && p.done === 0 ? <p className="text-sm text-neutral-500">لا معاملات على هذه الخدمة خلال آخر 12 شهراً.</p> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="فُتحت" value={p.opened} />
          <Stat label="أُنجزت" value={p.done} />
          <Stat label="أُلغيت/رُفضت" value={p.cancelled} hint={p.cancelRate != null ? `${p.cancelRate}% من المنتهية` : undefined} tone={p.cancelRate != null && p.cancelRate >= 20 ? "text-rose-700" : undefined} />
          <Stat label="في الموعد" value={p.onTime != null ? `${p.onTime}%` : "—"} hint={slaDays ? `خلال ${slaDays} يوم` : "لا مدة معيارية"} tone={onTimeTone} />
          <Stat label="وسيط المدة" value={p.sla ? `${p.sla.median} يوم` : "—"} hint={p.sla ? `من ${p.sla.n} معاملة` : "عينة غير كافية"} />
          <Stat label="ملاحظات الجهة" value={p.notesPer10 != null ? p.notesPer10 : "—"} hint="لكل 10 معاملات" />
        </div>

        <div className="max-w-2xl"><MonthlyChart data={p.monthly} /></div>

        {p.sla?.differs && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-sm">
            <p className="flex-1 text-neutral-800">
              <b>المدة المعيارية من الواقع:</b> 80% من آخر {p.sla.n} معاملة أُنجزت خلال <b>{p.sla.suggested} يوم</b>
              {slaDays ? <> (المسجّلة الآن {slaDays} يوم{p.sla.onTime != null && <>، ويلتزم بها {p.sla.onTime}% فقط</>})</> : <> ولا توجد مدة مسجّلة</>}.
            </p>
            {manage && <ConfirmForm action={applySuggestedSla} fields={{ id }} confirm={`تعديل المدة المعيارية إلى ${p.sla.suggested} يوم؟ تسري على المعاملات الجديدة فقط.`} label={`اعتماد ${p.sla.suggested} يوم`} className="btn-secondary !px-3 !py-1.5 !text-xs" />}
          </div>
        )}

        {money && (
          <div className="space-y-3 rounded-xl border border-neutral-100 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-navy-900">التسعير والربحية</h3>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
              <Link href="/requests/profitability" prefetch={false} className="link ms-auto text-xs">تقرير الربحية</Link>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="الإيراد (أتعاب المنجز)" value={formatSAR(m.revenue)} />
              <Stat label="صافي الربح" value={formatSAR(m.profit)} tone={m.profit < 0 ? "text-rose-700" : undefined} hint={m.advice.margin != null ? `هامش ${m.advice.margin}%` : undefined} />
              <Stat label="متوسط الأتعاب الفعلية" value={m.avgFee ? formatSAR(m.avgFee) : "—"} hint={stdFee != null ? `المعتادة ${formatSAR(stdFee)}` : "لا أتعاب معتادة"} />
              <Stat label="متوسط التكلفة" value={m.avgCost ? formatSAR(m.avgCost) : "—"} hint={m.rate ? `وقت الفريق بـ ${formatSAR(m.rate)}/ساعة` : "سعر الساعة غير مضبوط"} />
            </div>
            <ul className="space-y-1 text-xs text-neutral-600">
              {m.belowStd > 0 && <li>• {m.belowStd} معاملة منجزة بأتعاب أقل من المعتادة.</li>}
              {m.unpriced > 0 && <li>• {m.unpriced} معاملة منجزة بدون أتعاب مسجّلة (لا تدخل في حساب الهامش).</li>}
              {m.special.n > 0 && <li>• أسعار خاصة لـ {m.special.n} عميل{m.special.min != null && <> بين {formatSAR(m.special.min)} و{formatSAR(m.special.max ?? m.special.min)}</>}.</li>}
              {!m.rate && <li>• اضبط سعر الساعة في تقرير الربحية ليُحسب وقت الفريق ضمن التكلفة.</li>}
            </ul>
            {m.advice.suggested != null && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-navy-50/60 p-3 text-sm">
                <p className="flex-1 text-neutral-800">لتحقيق الهامش المستهدف ({m.target}%) يُقترح أن تكون الأتعاب المعتادة <b>{formatSAR(m.advice.suggested)}</b>.</p>
                {manage && <ConfirmForm action={applySuggestedPrice} fields={{ id }} confirm={`اعتماد ${formatSAR(m.advice.suggested)} أتعاباً معتادة للخدمة؟ تُعبّأ في المعاملات الجديدة فقط، ولا تتغير الأسعار الخاصة للعملاء.`} label="اعتماد السعر المقترح" className="btn-secondary !px-3 !py-1.5 !text-xs" />}
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h3 className="mb-2 text-sm font-bold text-navy-900">الموظفون على الخدمة</h3>
            {p.staff.length ? (
              <div className="overflow-x-auto">
                <table className="table text-sm">
                  <thead><tr><th>الموظف</th><th>منجز</th><th>وسيط المدة</th><th>في الموعد</th><th>التقييم</th></tr></thead>
                  <tbody>{p.staff.map((s) => (
                    <tr key={s.id}><td className="font-medium">{s.name}</td><td className="tabular-nums">{s.n}</td><td className="tabular-nums">{s.median} يوم</td>
                      <td className="tabular-nums">{s.onTime != null ? `${s.onTime}%` : "—"}</td><td className="tabular-nums">{s.rating != null ? s.rating.toFixed(1) : "—"}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="text-sm text-neutral-500">لا معاملات منجزة بعد.</p>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold text-navy-900">أكثر العملاء طلباً</h3>
            {p.topClients.length ? (
              <ul className="divide-y divide-neutral-100 text-sm">{p.topClients.map((c, i) => (
                <li key={i} className="flex items-center justify-between py-1.5"><span>{c.name}</span><b className="tabular-nums text-neutral-600">{c.n}</b></li>
              ))}</ul>
            ) : <p className="text-sm text-neutral-500">—</p>}
          </div>
        </div>

        {p.steps.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-bold text-navy-900">المدة الفعلية لكل خطوة</h3>
            <div className="overflow-x-auto">
              <table className="table text-sm">
                <thead><tr><th>#</th><th>الخطوة</th><th>المخطط</th><th>الفعلي (الوسيط)</th><th>العينة</th></tr></thead>
                <tbody>{p.steps.map((s) => (
                  <tr key={s.order}>
                    <td className="tabular-nums">{s.order + 1}</td><td className="font-medium">{s.title}</td>
                    <td className="tabular-nums">{s.planned != null ? `${s.planned} يوم` : "—"}</td>
                    <td className={`tabular-nums ${s.slow ? "font-semibold text-rose-700" : ""}`}>{s.median} يوم{s.slow && " · أبطأ من المخطط"}</td>
                    <td className="tabular-nums">{s.n}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        )}
      </>}
    </section>
  );
}
