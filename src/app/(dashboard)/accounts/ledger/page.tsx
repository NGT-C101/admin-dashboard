import Link from "next/link";
import { CheckCircle2, AlertTriangle, Download, RefreshCw } from "lucide-react";
import DateField from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { TYPE_LABELS, balances, syncLedger } from "@/lib/ledger";
import { dateKey } from "@/lib/time";
import { resyncLedger } from "../ledger-actions";
import LedgerTabs, { amt } from "./tabs";
import { periodOf } from "./period";

export const dynamic = "force-dynamic";

type SP = { from?: string; to?: string; all?: string };

// ميزان المراجعة: الرصيد الافتتاحي + حركة الفترة (مدين/دائن) + الرصيد الختامي لكل حساب
export default async function TrialBalancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const { from, to, query } = periodOf(sp);
  const sync = await syncLedger();
  const b = await balances(from, to);
  const showAll = sp.all === "1";
  const rows = b.accounts.filter((a) => {
    const t = b.totals.get(a.id)!;
    return showAll || t.opening || t.debit || t.credit || t.closing;
  });
  // مجاميع الميزان من الحسابات الفرعية فقط، بإشارة مدين/دائن
  let od = 0, oc = 0, md = 0, mc = 0, cd = 0, cc = 0;
  for (const a of b.accounts) {
    if (a.isGroup) continue;
    const x = b.own.get(a.id)!;
    const debitNature = a.type === "ASSET" || a.type === "EXPENSE";
    const o = debitNature ? x.opening : -x.opening, c = debitNature ? x.closing : -x.closing;
    if (o > 0) od += o; else oc -= o;
    if (c > 0) cd += c; else cc -= c;
    md += x.debit; mc += x.credit;
  }
  const balanced = md === mc && cd === cc;
  const side = (v: number, debitNature: boolean) => {
    const n = debitNature ? v : -v;
    return { d: n > 0 ? n : 0, c: n < 0 ? -n : 0 };
  };

  return (
    <div className="space-y-6">
      <PageHeader title="القيود والقوائم المالية" crumbs={[{ label: "الحسابات" }, { label: "ميزان المراجعة" }]}
        actions={<>
          <a href={`/api/accounts/ledger${query}`} className="btn-secondary"><Download size={16} /> Excel للمحاسب</a>
          {can(user, "accounts", "EDIT") && <form action={resyncLedger}><button className="btn-secondary"><RefreshCw size={16} /> تحديث القيود</button></form>}
        </>} />
      <LedgerTabs active="/accounts/ledger" query={query} />
      <p className="text-sm text-neutral-600">القيود تُولَّد تلقائياً من الفواتير والدفعات والرسوم الحكومية والمصروفات ومسيرات الرواتب والسلف والمشتريات، وتُحدَّث عند تعديل المستند. يضيف المدير القيود اليدوية (الافتتاحية، رأس المال، الرسوم البنكية، سداد التأمينات…) من «دفتر اليومية».{(sync.created || sync.updated || sync.removed) ? <span className="text-emerald-700"> — حُدِّث الآن: {sync.created} جديد، {sync.updated} معدَّل، {sync.removed} محذوف.</span> : null}{sync.frozen ? <span className="text-amber-700"> — {sync.frozen} مستند تغيّر بعد إقفال فترته ولم يُعدَّل قيده (<Link href="/accounts/period-lock" prefetch={false} className="link">إقفال الفترات</Link>).</span> : null}</p>

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">من</span><DateField name="from" defaultValue={dateKey(from)} /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">إلى</span><DateField name="to" defaultValue={dateKey(to)} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="all" value="1" defaultChecked={showAll} /> كل الحسابات (حتى بلا حركة)</label>
        <button className="btn-primary">عرض</button>
      </form>

      <div className={`flex items-center gap-2 rounded-lg p-3 text-sm ring-1 ${balanced ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200"}`}>
        {balanced ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
        {balanced ? `الميزان متوازن — ${formatDate(from)} إلى ${formatDate(to)}` : "الميزان غير متوازن — راجع القيود اليدوية"}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[900px] text-sm">
          <thead>
            <tr><th rowSpan={2}>الرمز</th><th rowSpan={2}>الحساب</th><th rowSpan={2}>النوع</th><th colSpan={2} className="text-center">الرصيد الافتتاحي</th><th colSpan={2} className="text-center">حركة الفترة</th><th colSpan={2} className="text-center">الرصيد الختامي</th></tr>
            <tr><th>مدين</th><th>دائن</th><th>مدين</th><th>دائن</th><th>مدين</th><th>دائن</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-neutral-500">لا توجد حركة في هذه الفترة.</td></tr>}
            {rows.map((a) => {
              const t = b.totals.get(a.id)!, dn = a.type === "ASSET" || a.type === "EXPENSE";
              const o = side(t.opening, dn), c = side(t.closing, dn);
              const pad = { paddingInlineStart: `${(b.depth.get(a.id) ?? 0) * 18 + 8}px` };
              return (
                <tr key={a.id} className={a.isGroup ? "bg-neutral-50 font-semibold" : ""}>
                  <td className="font-mono">{a.code}</td>
                  <td style={pad}>{a.isGroup ? a.name : <Link href={`/accounts/ledger/account/${a.id}${query}`} className="link">{a.name}</Link>}</td>
                  <td className="text-xs text-neutral-500">{TYPE_LABELS[a.type]}</td>
                  <td dir="ltr">{amt(o.d)}</td><td dir="ltr">{amt(o.c)}</td>
                  <td dir="ltr">{amt(t.debit)}</td><td dir="ltr">{amt(t.credit)}</td>
                  <td dir="ltr">{amt(c.d)}</td><td dir="ltr">{amt(c.c)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold"><td colSpan={3}>المجموع</td><td dir="ltr">{amt(od, false)}</td><td dir="ltr">{amt(oc, false)}</td><td dir="ltr">{amt(md, false)}</td><td dir="ltr">{amt(mc, false)}</td><td dir="ltr">{amt(cd, false)}</td><td dir="ltr">{amt(cc, false)}</td></tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
