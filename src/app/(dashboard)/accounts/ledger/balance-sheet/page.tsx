import Link from "next/link";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import DateField from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import PrintButton from "@/components/PrintButton";
import { requireSection } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import type { AccountType } from "@prisma/client";
import { balances, profitOf, syncLedger } from "@/lib/ledger";
import { dateKey } from "@/lib/time";
import LedgerTabs, { amt } from "../tabs";
import { periodOf } from "../period";

export const dynamic = "force-dynamic";

// المركز المالي في تاريخ «إلى» + قائمة الدخل للفترة — من القيود مباشرة
export default async function BalanceSheetPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireSection("accounts");
  const sp = await searchParams;
  const { from, to, query } = periodOf(sp);
  await syncLedger();
  const b = await balances(from, to);
  const leaves = (type: AccountType, field: "closing" | "move") => b.accounts.filter((a) => !a.isGroup && a.type === type).map((a) => {
    const x = b.own.get(a.id)!;
    const v = field === "closing" ? x.closing : x.closing - x.opening;
    return { a, v };
  }).filter((r) => r.v !== 0);
  const sum = (rows: { v: number }[]) => rows.reduce((s, r) => s + r.v, 0);

  const assets = leaves("ASSET", "closing"), liab = leaves("LIABILITY", "closing"), equity = leaves("EQUITY", "closing");
  const retained = profitOf(b, "closing"); // أرباح متراكمة حتى التاريخ (لم تُقفل في حقوق الملكية)
  const totalAssets = sum(assets), totalLE = sum(liab) + sum(equity) + retained;
  const rev = leaves("REVENUE", "move"), exp = leaves("EXPENSE", "move");
  const profit = sum(rev) - sum(exp);
  const Row = ({ label, v, href, bold }: { label: string; v: number; href?: string; bold?: boolean }) => (
    <tr className={bold ? "font-bold" : ""}><td>{href ? <Link href={href} className="link">{label}</Link> : label}</td><td dir="ltr" className={`text-left ${v < 0 ? "text-rose-700" : ""}`}>{amt(v, false)}</td></tr>
  );
  const link = (id: string) => `/accounts/ledger/account/${id}${query}`;

  return (
    <div className="space-y-6">
      <PageHeader title="المركز المالي وقائمة الدخل" crumbs={[{ label: "الحسابات" }, { label: "القيود", href: "/accounts/ledger" }, { label: "المركز المالي" }]} actions={<PrintButton />} />
      <LedgerTabs active="/accounts/ledger/balance-sheet" query={query} />
      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">قائمة الدخل من</span><DateField name="from" defaultValue={dateKey(from)} /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">حتى (تاريخ المركز المالي)</span><DateField name="to" defaultValue={dateKey(to)} /></label>
        <button className="btn-primary">عرض</button>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">قائمة المركز المالي في {formatDate(to)}</h2>
          <table className="table text-sm">
            <tbody>
              <tr className="bg-neutral-50"><td colSpan={2} className="font-semibold">الأصول</td></tr>
              {assets.map((r) => <Row key={r.a.id} label={r.a.name} v={r.v} href={link(r.a.id)} />)}
              <Row label="إجمالي الأصول" v={totalAssets} bold />
              <tr className="bg-neutral-50"><td colSpan={2} className="font-semibold">الخصوم</td></tr>
              {liab.map((r) => <Row key={r.a.id} label={r.a.name} v={r.v} href={link(r.a.id)} />)}
              <Row label="إجمالي الخصوم" v={sum(liab)} bold />
              <tr className="bg-neutral-50"><td colSpan={2} className="font-semibold">حقوق الملكية</td></tr>
              {equity.map((r) => <Row key={r.a.id} label={r.a.name} v={r.v} href={link(r.a.id)} />)}
              <Row label="الأرباح (الخسائر) المتراكمة غير المُقفلة" v={retained} />
              <Row label="إجمالي حقوق الملكية" v={sum(equity) + retained} bold />
              <Row label="إجمالي الخصوم وحقوق الملكية" v={totalLE} bold />
            </tbody>
          </table>
          <p className={`flex items-center gap-2 text-sm ${totalAssets === totalLE ? "text-emerald-700" : "text-rose-700"}`}>
            {totalAssets === totalLE ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            {totalAssets === totalLE ? "الأصول = الخصوم + حقوق الملكية" : `فرق ${amt(totalAssets - totalLE, false)} — راجع القيود اليدوية`}
          </p>
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">قائمة الدخل من {formatDate(from)} إلى {formatDate(to)}</h2>
          <table className="table text-sm">
            <tbody>
              <tr className="bg-neutral-50"><td colSpan={2} className="font-semibold">الإيرادات</td></tr>
              {rev.map((r) => <Row key={r.a.id} label={r.a.name} v={r.v} href={link(r.a.id)} />)}
              <Row label="إجمالي الإيرادات" v={sum(rev)} bold />
              <tr className="bg-neutral-50"><td colSpan={2} className="font-semibold">المصروفات</td></tr>
              {exp.map((r) => <Row key={r.a.id} label={r.a.name} v={r.v} href={link(r.a.id)} />)}
              <Row label="إجمالي المصروفات" v={sum(exp)} bold />
              <Row label={profit >= 0 ? "صافي الربح" : "صافي الخسارة"} v={profit} bold />
            </tbody>
          </table>
          <p className="text-xs text-neutral-500">الرسوم الحكومية التي يدفعها المكتب عن العملاء لا تدخل الإيرادات ولا المصروفات؛ تظهر أصلاً «مستحقة الاسترداد» حتى تُسترد. الأرقام للمتابعة الإدارية وتُراجع مع المحاسب القانوني.</p>
        </section>
      </div>
    </div>
  );
}
