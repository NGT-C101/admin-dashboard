// تبويب «المحفظة المالية» (لمن له صلاحية الحسابات فقط): العقود، المفوتر، المحصّل، المتبقي، التكلفة، الصافي، الدفعات
import Link from "next/link";
import { clientProfits } from "@/lib/client-profit";
import { CalendarClock, FileSpreadsheet, HandCoins, Landmark, PiggyBank, Receipt, TrendingUp, Wallet } from "lucide-react";
import { ScoreRing } from "@/components/clients/ComplianceSection";
import { clientFinance } from "@/lib/client-finance";
import { formatDate } from "@/lib/format";
import { VIEW_LABELS } from "@/lib/invoices";
import { riyadhToday } from "@/lib/time";

const SAR = (n: number) => `${Math.round(n).toLocaleString("en-US")}`;
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const SERIES = "#338ced"; // لون السلسلة الوحيدة (الأول في اللوحة الفئوية المتحقق منها)
const VIEW_TONE: Record<string, string> = {
  PAID: "text-emerald-300", PARTIAL: "text-amber-200", OVERDUE: "text-rose-300", UNPAID: "text-sky-300",
  CREDITED: "text-[#9fb0bd]", CREDIT_NOTE: "text-violet-300", DEBIT_NOTE: "text-orange-300", DRAFT: "text-[#9fb0bd]",
};

function CumulativeChart({ data }: { data: { start: Date; amount: number; total: number }[] }) {
  const W = 640, H = 220, L = 56, R = 12, T = 14, B = 30;
  const max = Math.max(1, ...data.map((d) => d.total));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => W - R - (i * (W - L - R)) / (data.length - 1); // من اليمين لليسار (اتجاه القراءة)
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const pts = data.map((d, i) => `${x(i)},${y(d.total)}`).join(" ");
  const area = `${x(0)},${y(0)} ${pts} ${x(data.length - 1)},${y(0)}`;
  const ticks = [0, 0.5, 1].map((f) => f * top);
  const last = data[data.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ direction: "ltr" }} role="img" aria-label={`التحصيل التراكمي لآخر 12 شهراً: ${SAR(last.total)} ريال`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.07)" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#9fb0bd">{t >= 1000 ? `${Math.round(t / 1000)}k` : Math.round(t)}</text>
        </g>
      ))}
      <polygon className="fx-fade" points={area} fill={SERIES} opacity=".14" />
      <polyline points={pts} pathLength={1} className="fx-line" fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={i}>
          <circle className="fx-dot" cx={x(i)} cy={y(d.total)} r={d.amount ? 4 : 0} fill={SERIES} stroke="#0f1c2b" strokeWidth="2" />
          {i % 2 === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#9fb0bd">{MONTHS[d.start.getUTCMonth()]}</text>}
          {/* منطقة تمرير أكبر من النقطة: تلميح بالشهر والمحصّل فيه والتراكمي */}
          <rect x={x(i) - (W - L - R) / (data.length - 1) / 2} y={T} width={(W - L - R) / (data.length - 1)} height={H - T - B} fill="transparent">
            <title>{`${MONTHS[d.start.getUTCMonth()]} ${d.start.getUTCFullYear()}\nالمحصّل في الشهر: ${SAR(d.amount)} ريال\nالتراكمي: ${SAR(d.total)} ريال`}</title>
          </rect>
        </g>
      ))}
      <text x={x(data.length - 1) + 4} y={y(last.total) - 10} textAnchor="start" fontSize="12" fontWeight="700" fill="#e6edf3">{SAR(last.total)}</text>
    </svg>
  );
}

export default async function FinanceTab({ clientId }: { clientId: string }) {
  const today = riyadhToday();
  const f = await clientFinance(clientId, today);
  // ربحية آخر 12 شهراً: الإيراد قبل الضريبة مقابل كل تكاليف الخدمة (بما فيها وقت الفريق)
  const yearAgo = new Date(Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), today.getUTCDate() + 1));
  const pr = (await clientProfits(yearAgo, new Date(today.getTime() + 86_400_000), [clientId]))[0];
  const tiles = [
    { label: "قيمة العقود", hint: `${f.contracts} ${f.contracts === 1 ? "عقد" : "عقود"} قائمة`, value: f.contractValue, icon: FileSpreadsheet, tone: "text-white" },
    { label: "المفوتر", hint: `${f.invoiceCount} فاتورة صادرة (بعد الإشعارات)`, value: f.invoiced, icon: Receipt, tone: "text-white" },
    { label: "المحصّل", hint: "مجموع الدفعات المسجلة", value: f.collected, icon: HandCoins, tone: "text-emerald-300" },
    { label: "المتبقي", hint: f.overdueCount ? `منه ${SAR(f.overdueAmount)} متأخر` : "لا متأخرات", value: f.remaining, icon: Wallet, tone: f.overdueCount ? "text-rose-300" : "text-amber-200" },
    { label: "تكلفة التنفيذ", hint: "إسناد خارجي + رسوم دفعها المكتب ولم تُسترد", value: f.cost, icon: Landmark, tone: "text-white" },
    { label: "الصافي", hint: "المحصّل − تكلفة التنفيذ", value: f.net, icon: PiggyBank, tone: f.net >= 0 ? "text-emerald-300" : "text-rose-300" },
  ];

  return (
    <div className="nx space-y-4">
      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <Wallet size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">المحفظة المالية</h2>
            <p className="text-xs text-[#9fb0bd]">المبالغ بالريال السعودي شاملة الضريبة · تظهر لقسم الحسابات فقط</p>
          </div>
          <Link href={`/accounts/statements/${clientId}`} className="nx-pill-gold ms-auto !py-1.5 !text-xs"><Receipt size={14} /> كشف الحساب</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <div className="col-span-2 flex items-center gap-3 rounded-2xl border border-[var(--id-gold)]/30 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3 md:col-span-1 xl:col-span-1">
            <ScoreRing score={f.collectionPct} size="sm" dark />
            <div><div className="text-sm font-semibold text-white">نسبة التحصيل</div><div className="text-[11px] text-[#9fb0bd]">من المفوتر</div></div>
          </div>
          {tiles.map((t) => (
            <div key={t.label} className="rounded-2xl border border-white/10 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3">
              <div className="flex items-center justify-between"><span className="text-sm text-[#dbe4ea]">{t.label}</span><t.icon size={17} className="text-[var(--id-gold-hi)]" aria-hidden="true" /></div>
              <div className={`nx-num mt-1 text-xl font-bold ${t.tone}`}>{SAR(t.value)}</div>
              <div className="text-[11px] leading-snug text-[#9fb0bd]">{t.hint}</div>
            </div>
          ))}
        </div>
      </section>

      {pr && (
        <section className="nx-card space-y-3 border-[var(--id-gold)]/25 bg-[#0f1c2b]" aria-labelledby="cl-profit-h">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="cl-profit-h" className="nx-h flex items-center gap-2 text-base"><PiggyBank size={18} className="text-[var(--id-gold-hi)]" aria-hidden="true" /> ربحية العميل — آخر 12 شهراً</h3>
            <Link href="/accounts/client-profitability" className="ms-auto text-xs text-[var(--id-gold-hi)] hover:underline">مقارنة بكل العملاء</Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3 xl:grid-cols-6">
            {([
              ["الإيراد قبل الضريبة", pr.revenue, "text-white"],
              ["الإسناد والرسوم غير المستردة", -(pr.external + pr.unreimbursed), "text-[#dbe4ea]"],
              ["مصروفات المعاملات", -pr.expenses, "text-[#dbe4ea]"],
              [`وقت الفريق (${pr.hours} ساعة)`, -pr.staff, "text-[#dbe4ea]"],
              ["صافي الربح", pr.profit, pr.profit >= 0 ? "text-emerald-300" : "text-rose-300"],
            ] as const).map(([l, v, tone]) => (
              <div key={l} className="rounded-2xl border border-white/10 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3">
                <dt className="text-[11px] text-[#9fb0bd]">{l}</dt>
                <dd className={`nx-num mt-1 text-lg font-bold ${tone}`}>{SAR(v)}</dd>
              </div>
            ))}
            <div className="rounded-2xl border border-[var(--id-gold)]/30 bg-gradient-to-b from-[#16273a] to-[#101e2d] p-3">
              <dt className="text-[11px] text-[#9fb0bd]">الهامش</dt>
              <dd className={`nx-num mt-1 text-lg font-bold ${pr.margin !== null && pr.margin < 0 ? "text-rose-300" : "text-[#f6e2b0]"}`}>{pr.margin === null ? "—" : `${pr.margin}%`}</dd>
            </div>
          </dl>
          <p className="text-[11px] text-[#9fb0bd]">{pr.txCount} معاملة بدأت في الفترة. الإيراد من الفواتير الصادرة بعد الإشعارات، ووقت الفريق بسعر الساعة الموحد في تقرير ربحية المعاملات.</p>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h flex items-center gap-2 text-base"><TrendingUp size={18} className="text-[var(--id-gold-hi)]" aria-hidden="true" /> التحصيل التراكمي — آخر 12 شهراً</h3>
          <p className="mb-2 text-[11px] text-[#9fb0bd]">مرّر على أي شهر لرؤية المحصّل فيه</p>
          <CumulativeChart data={f.cumulative} />
          <details className="mt-2 text-xs text-[#c8d3dc]">
            <summary className="cursor-pointer text-[#9fb0bd]">عرض كجدول</summary>
            <table className="nx-table mt-2"><thead><tr><th>الشهر</th><th>المحصّل</th><th>التراكمي</th></tr></thead>
              <tbody>{f.cumulative.map((m) => <tr key={m.start.toISOString()}><td>{MONTHS[m.start.getUTCMonth()]} {m.start.getUTCFullYear()}</td><td className="nx-num">{SAR(m.amount)}</td><td className="nx-num">{SAR(m.total)}</td></tr>)}</tbody>
            </table>
          </details>
        </section>

        <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
          <h3 className="nx-h mb-2 flex items-center gap-2 text-base"><CalendarClock size={18} className="text-[var(--id-gold-hi)]" aria-hidden="true" /> الدفعات القادمة</h3>
          {f.due.length ? (
            <ol className="relative space-y-3 border-s border-white/10 ps-4">
              {f.due.slice(0, 8).map((d, i) => (
                <li key={`${d.invoiceId}-${i}`} className="relative">
                  <span className={`absolute -start-[1.3rem] top-1.5 size-2.5 rounded-full ${d.overdue ? "bg-rose-400" : i === 0 || (i > 0 && f.due[i - 1].overdue) ? "bg-[var(--id-gold)]" : "bg-white/30"}`} aria-hidden="true" />
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <b className={`nx-num text-sm ${d.overdue ? "text-rose-300" : "text-white"}`}>{SAR(d.amount)}</b>
                    <span className="text-xs text-[#c8d3dc]">{formatDate(d.date)}</span>
                    {d.overdue && <span className="rounded-full border border-rose-400/40 px-1.5 text-[10px] text-rose-300">متأخرة</span>}
                  </div>
                  <Link href={`/accounts/invoices/${d.invoiceId}`} className="text-[11px] text-[#9fb0bd] hover:underline" dir="ltr">{d.label}</Link>
                </li>
              ))}
            </ol>
          ) : <p className="rounded-xl bg-emerald-500/10 p-4 text-center text-sm text-emerald-300">لا توجد مبالغ مستحقة على العميل.</p>}
          {f.due.length > 8 && <p className="mt-2 text-xs text-[#9fb0bd]">و{f.due.length - 8} دفعات أخرى في كشف الحساب.</p>}
        </section>
      </div>

      <section className="nx-card border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <h3 className="nx-h mb-2 text-base">الفواتير</h3>
        {f.rows.length ? (
          <div className="overflow-x-auto">
            <table className="nx-table min-w-[640px]">
              <thead><tr><th>الرقم</th><th>التاريخ</th><th>الاستحقاق</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr></thead>
              <tbody>
                {f.rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/accounts/invoices/${r.id}`} className="nx-link" dir="ltr">{r.no}</Link></td>
                    <td>{r.issueDate ? formatDate(r.issueDate) : "—"}</td>
                    <td>{r.dueDate ? formatDate(r.dueDate) : "—"}</td>
                    <td className="nx-num">{SAR(r.total)}</td>
                    <td className="nx-num">{SAR(r.paid)}</td>
                    <td className="nx-num">{r.balance > 0 ? SAR(r.balance) : "—"}</td>
                    <td className={VIEW_TONE[r.view]}>{VIEW_LABELS[r.view]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="rounded-xl bg-white/5 p-6 text-center text-sm text-[#9fb0bd]">لا توجد فواتير صادرة لهذا العميل.</p>}
      </section>
    </div>
  );
}
