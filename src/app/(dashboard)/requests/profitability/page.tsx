// تقرير ربحية المعاملات المنجزة: الأتعاب مقابل تكاليف الإسناد والرسوم غير المستردة ووقت الفريق (بسعر ساعة موحد)
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Percent, TrendingUp, Wallet } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR, txNumber } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { type Fingerprint, fingerprint, getHourlyRate } from "@/lib/tx-fingerprint";
import { PERIODS, periodStart } from "@/lib/tx-list";
import { saveHourlyRate } from "./actions";

export const metadata = { title: "تقرير ربحية المعاملات" };

type Row = { key: string; name: string; n: number; fee: number; hours: number; staff: number; other: number; profit: number };
const group = (list: { k: string; name: string; fp: Fingerprint }[]) => {
  const m = new Map<string, Row>();
  for (const x of list) {
    const r = m.get(x.k) ?? { key: x.k, name: x.name, n: 0, fee: 0, hours: 0, staff: 0, other: 0, profit: 0 };
    r.n++; r.fee += x.fp.fee; r.hours += x.fp.hours; r.staff += x.fp.staff; r.other += x.fp.external + x.fp.unreimbursed; r.profit += x.fp.profit;
    m.set(x.k, r);
  }
  return [...m.values()].sort((a, b) => b.profit - a.profit);
};
const margin = (r: { fee: number; profit: number }) => (r.fee > 0 ? Math.round((r.profit / r.fee) * 100) : null);

function Table({ title, rows, first }: { title: string; rows: Row[]; first: string }) {
  return (
    <div className="card overflow-x-auto">
      <h2 className="p-4 pb-2 font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="px-4 pb-4 text-sm text-neutral-500">لا توجد معاملات منجزة في الفترة.</p> : (
        <table className="table">
          <thead><tr><th>{first}</th><th>العدد</th><th>الأتعاب</th><th>الساعات</th><th>وقت الفريق</th><th>تكاليف أخرى</th><th>صافي الربح</th><th>الهامش</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const mg = margin(r);
              return (
                <tr key={r.key}>
                  <td className="font-medium">{r.name}</td><td className="tabular-nums">{r.n}</td><td className="tabular-nums">{formatSAR(r.fee)}</td>
                  <td className="tabular-nums">{r.hours.toFixed(1)}</td><td className="tabular-nums">{formatSAR(r.staff)}</td><td className="tabular-nums">{formatSAR(r.other)}</td>
                  <td className={`tabular-nums font-semibold ${r.profit < 0 ? "text-rose-600" : ""}`}>{formatSAR(r.profit)}</td>
                  <td className={`tabular-nums ${mg !== null && mg < 0 ? "text-rose-600" : ""}`}>{mg === null ? "—" : `${mg}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default async function ProfitabilityPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  if (!can(user, "requests", "EDIT")) notFound(); // الأتعاب تظهر لمن يحق له تعديل المعاملات (كما في التحليلات)
  const { p = "90" } = await searchParams;
  const start = periodStart(p);
  const rate = await getHourlyRate();
  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { stage: { kind: "DONE" }, stageChangedAt: { gte: start } }] },
    select: {
      id: true, number: true, title: true, fee: true, serviceType: { select: { id: true, name: true } }, assignee: { select: { id: true, name: true } },
      company: { select: { client: { select: { id: true, name: true } } } },
      externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
    },
  });
  const mins = await db.txTimeLog.groupBy({ by: ["transactionId"], where: { transactionId: { in: txs.map((t) => t.id) } }, _sum: { minutes: true } });
  const mm = new Map(mins.map((x) => [x.transactionId, x._sum.minutes ?? 0]));
  const list = txs.map((t) => ({ t, fp: fingerprint({ ...t, minutes: mm.get(t.id) ?? 0 }, rate) }));
  const tot = list.reduce((a, { fp }) => ({ fee: a.fee + fp.fee, profit: a.profit + fp.profit, hours: a.hours + fp.hours }), { fee: 0, profit: 0, hours: 0 });
  const losses = list.filter((x) => x.fp.profit < 0).sort((a, b) => a.fp.profit - b.fp.profit).slice(0, 10);
  const tm = margin(tot);

  return (
    <div className="space-y-6">
      <PageHeader title="تقرير ربحية المعاملات" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "تقرير الربحية" }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => (
          <Link key={k} href={`/requests/profitability?p=${k}`}
            className={`rounded-full border px-3 py-1.5 text-sm ${p === k ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
        ))}
        <span className="text-xs text-navy-200">المعاملات المنجزة خلال الفترة · صافي الربح = الأتعاب − الإسناد الخارجي − الرسوم غير المستردة − وقت الفريق</span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="الأتعاب" value={formatSAR(tot.fee)} icon={Wallet} hint={`${list.length} معاملة`} />
        <Kpi label="صافي الربح" value={formatSAR(tot.profit)} icon={TrendingUp} tone={tot.profit < 0 ? "text-rose-300" : "text-white"} />
        <Kpi label="متوسط الهامش" value={tm === null ? "—" : `${tm}%`} icon={Percent} />
        <Kpi label="ساعات العمل المسجلة" value={tot.hours.toFixed(1)} icon={Clock} hint={rate > 0 ? `بسعر ${formatSAR(rate)} للساعة` : "سعر الساعة غير مضبوط"} />
      </div>

      <div className="card p-4">
        <h2 className="font-semibold">سعر الساعة الموحّد للمكتب</h2>
        <p className="mt-1 text-xs text-neutral-500">يُستخدم لتقدير تكلفة وقت الفريق من سجل الوقت في كل معاملة. سعر واحد للمكتب كله، ولا يعتمد على رواتب الموظفين.</p>
        {can(user, "requests", "MANAGE") ? (
          <ActionForm action={saveHourlyRate} submitLabel="حفظ" resetOnSuccess={false} className="mt-3 flex flex-wrap items-center gap-2 [&>button]:shrink-0">
            <input name="rate" type="number" min={0} max={10000} step="0.01" defaultValue={rate || ""} placeholder="مثال: 120" className="input w-40" aria-label="سعر الساعة بالريال" />
            <span className="text-sm text-neutral-500">ريال / ساعة</span>
          </ActionForm>
        ) : <p className="mt-2 text-sm">{rate > 0 ? `${formatSAR(rate)} للساعة` : "لم يُضبط بعد — يضبطه صاحب الإدارة الكاملة."}</p>}
      </div>

      <Table title="حسب الخدمة" first="الخدمة" rows={group(list.map(({ t, fp }) => ({ k: t.serviceType?.id ?? "-", name: t.serviceType?.name ?? "بلا خدمة", fp })))} />
      <Table title="حسب الموظف المسؤول" first="الموظف" rows={group(list.map(({ t, fp }) => ({ k: t.assignee?.id ?? "-", name: t.assignee?.name ?? "بلا مسؤول", fp })))} />
      <Table title="حسب العميل" first="العميل" rows={group(list.map(({ t, fp }) => ({ k: t.company.client.id, name: t.company.client.name, fp }))).slice(0, 20)} />

      <div className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">معاملات خاسرة</h2>
        {losses.length === 0 ? <p className="px-4 pb-4 text-sm text-neutral-500">لا توجد معاملات خاسرة في الفترة.</p> : (
          <table className="table">
            <thead><tr><th>المعاملة</th><th>الأتعاب</th><th>التكاليف</th><th>الخسارة</th></tr></thead>
            <tbody>
              {losses.map(({ t, fp }) => (
                <tr key={t.id}>
                  <td><Link href={`/requests/all/${t.id}?tab=quality`} className="link"><span dir="ltr">{txNumber(t.number)}</span></Link> {t.title}</td>
                  <td className="tabular-nums">{formatSAR(fp.fee)}</td><td className="tabular-nums">{formatSAR(fp.costs)}</td><td className="tabular-nums font-semibold text-rose-600">{formatSAR(fp.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
