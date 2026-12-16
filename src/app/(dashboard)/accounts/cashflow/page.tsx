import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { cashflow, getCashBalance, type FlowLine } from "@/lib/cashflow";
import { formatDate, formatSAR } from "@/lib/format";
import { DAY_MS, GREGORIAN_MONTHS, parseDateKey, riyadhToday } from "@/lib/time";
import { setCashBalance } from "../cashflow-actions";

export const dynamic = "force-dynamic";

const fmt = (v: number) => (Math.abs(v) < 0.005 ? "—" : formatSAR(v));

// التدفق النقدي المتوقع: هل يكفي النقد للأشهر القادمة؟
export default async function CashflowPage({ searchParams }: { searchParams: Promise<{ late?: string }> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const includeLate = sp.late !== "0";
  const today = riyadhToday();
  const [cf, bal] = await Promise.all([cashflow(today, includeLate), getCashBalance()]);
  const manage = can(user, "accounts", "MANAGE");
  const staleDays = bal ? Math.floor((today.getTime() - parseDateKey(bal.asOf).getTime()) / DAY_MS) : 0;

  let run = bal?.amount ?? 0;
  const closing = cf.net.map((n) => (run = Math.round((run + n) * 100) / 100));
  const firstNeg = bal ? closing.findIndex((v) => v < 0) : -1;
  const lowest = bal ? Math.min(...closing) : null;

  const Row = ({ l, tone }: { l: FlowLine; tone: string }) => (
    <tr>
      <td className="whitespace-nowrap">{l.label}{l.note && <div className="text-xs text-neutral-500">{l.note}</div>}</td>
      {l.values.map((v, k) => <td key={k} className={`whitespace-nowrap ${v ? tone : "text-neutral-400"}`}>{fmt(v)}</td>)}
    </tr>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="التدفق النقدي المتوقع" crumbs={[{ label: "الحسابات" }, { label: "التدفق النقدي" }]}
        actions={<Link href={`/accounts/cashflow?late=${includeLate ? "0" : "1"}`} className="btn-secondary">{includeLate ? "استبعاد المتأخرات" : "احتساب المتأخرات"}</Link>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs text-neutral-500">الرصيد النقدي الحالي</div>
          <div className="mt-1 text-lg font-bold sm:text-2xl">{bal ? formatSAR(bal.amount) : "غير مُدخل"}</div>
          {bal && <div className={`text-xs ${staleDays > 7 ? "text-amber-700" : "text-neutral-500"}`}>بتاريخ {formatDate(parseDateKey(bal.asOf))} — {bal.by}{staleDays > 7 ? " (حدّثه)" : ""}</div>}
        </div>
        <div className="card p-4"><div className="text-xs text-neutral-500">متوقع تحصيله (6 أشهر)</div><div className="mt-1 text-lg font-bold sm:text-2xl text-emerald-700">{formatSAR(cf.ins.reduce((s, v) => s + v, 0))}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">متوقع صرفه (6 أشهر)</div><div className="mt-1 text-lg font-bold sm:text-2xl text-rose-700">{formatSAR(cf.outs.reduce((s, v) => s + v, 0))}</div></div>
        <div className="card p-4">
          <div className="text-xs text-neutral-500">أدنى رصيد متوقع</div>
          <div className={`mt-1 text-lg font-bold sm:text-2xl ${lowest !== null && lowest < 0 ? "text-rose-700" : ""}`}>{lowest === null ? "—" : formatSAR(lowest)}</div>
          {firstNeg >= 0 && <div className="text-xs text-rose-700">عجز متوقع في {GREGORIAN_MONTHS[cf.months[firstNeg].getUTCMonth()]}</div>}
        </div>
      </div>

      {firstNeg >= 0 && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800 ring-1 ring-rose-200">
          تنبيه: الرصيد المتوقع يصبح سالباً في {GREGORIAN_MONTHS[cf.months[firstNeg].getUTCMonth()]} {cf.months[firstNeg].getUTCFullYear()} — سرّع تحصيل المتأخرات ({formatSAR(cf.lateTotal)}) أو أجّل مصروفات غير ضرورية.
        </p>
      )}

      {manage && (
        <Collapsible label={bal ? "تحديث الرصيد النقدي الحالي" : "إدخال الرصيد النقدي الحالي (نقطة البداية)"}>
          <ActionForm action={setCashBalance} submitLabel="حفظ الرصيد" resetOnSuccess={false}>
            <input name="amount" required inputMode="decimal" dir="ltr" className="input max-w-xs" defaultValue={bal?.amount} placeholder="مجموع الحسابات البنكية والصندوق اليوم" />
          </ActionForm>
        </Collapsible>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[900px]">
          <thead>
            <tr><th>البند</th>{cf.months.map((m, k) => <th key={k} className="whitespace-nowrap">{GREGORIAN_MONTHS[m.getUTCMonth()]} {m.getUTCFullYear()}{k === 0 && <span className="block text-xs font-normal text-neutral-500">المتبقي من الشهر</span>}</th>)}</tr>
          </thead>
          <tbody>
            <tr className="bg-emerald-50/50"><td colSpan={7} className="font-semibold text-emerald-800">المتوقع تحصيله</td></tr>
            {cf.inflow.map((l) => <Row key={l.key} l={l} tone="text-emerald-700" />)}
            <tr className="font-semibold"><td>إجمالي التحصيل</td>{cf.ins.map((v, k) => <td key={k} className="whitespace-nowrap">{fmt(v)}</td>)}</tr>
            <tr className="bg-rose-50/50"><td colSpan={7} className="font-semibold text-rose-800">المتوقع صرفه</td></tr>
            {cf.outflow.map((l) => <Row key={l.key} l={l} tone="text-rose-700" />)}
            <tr className="font-semibold"><td>إجمالي الصرف</td>{cf.outs.map((v, k) => <td key={k} className="whitespace-nowrap">{fmt(v)}</td>)}</tr>
          </tbody>
          <tfoot>
            <tr className="font-bold"><td>صافي الشهر</td>{cf.net.map((v, k) => <td key={k} className={`whitespace-nowrap ${v < 0 ? "text-rose-700" : "text-emerald-700"}`}>{fmt(v)}</td>)}</tr>
            {bal && <tr className="font-bold"><td>الرصيد المتوقع آخر الشهر</td>{closing.map((v, k) => <td key={k} className={`whitespace-nowrap ${v < 0 ? "text-rose-700" : ""}`}>{formatSAR(v)}</td>)}</tr>}
          </tfoot>
        </table>
      </div>

      <p className="text-xs leading-relaxed text-neutral-500">
        تقدير لمساعدة القرار: الفواتير والأقساط في مواعيد استحقاقها، والعقود السارية بقيمتها مع الضريبة بعد مدة السداد الافتراضية، والرواتب بإجمالي آخر مسير معتمد،
        والمصروفات بمتوسط آخر 3 أشهر، والضريبة بصافي كل ربع في الشهر التالي لنهايته (إن كانت سُددت فتجاهلها). المتأخرات تُحتسب في الشهر الحالي ويمكن استبعادها من الزر أعلاه.
      </p>
    </div>
  );
}
