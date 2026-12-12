import Link from "next/link";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { markFeesReimbursed } from "../gov-fee-actions";

export const dynamic = "force-dynamic";

// الرسوم الحكومية التي سددها المكتب عن العملاء ولم تُسترد بعد (خارج الفواتير، بلا ضريبة)
export default async function GovFeesPage() {
  const user = await requireSection("accounts");
  const edit = can(user, "accounts", "EDIT");
  const today = riyadhToday();
  const [rows, recent] = await Promise.all([
    db.txPayment.findMany({
      where: { payer: "OFFICE", reimbursedAt: null },
      orderBy: { paidAt: "asc" },
      select: {
        id: true, amount: true, paidAt: true, sadadNo: true,
        transaction: { select: { id: true, number: true, title: true, company: { select: { name: true, client: { select: { id: true, name: true } } } } } },
      },
    }),
    db.txPayment.aggregate({ where: { payer: "OFFICE", reimbursedAt: { gte: new Date(today.getTime() - 30 * DAY_MS) } }, _sum: { amount: true }, _count: true }),
  ]);
  const days = (d: Date) => Math.max(0, Math.floor((today.getTime() - d.getTime()) / DAY_MS));
  const groups = Object.values(Object.groupBy(rows, (r) => r.transaction.company.client.id)).map((l) => ({
    client: l![0].transaction.company.client, rows: l!, total: l!.reduce((s, r) => s + Number(r.amount), 0), oldest: days(l![0].paidAt),
  })).sort((a, b) => b.oldest - a.oldest);
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const old = rows.filter((r) => days(r.paidAt) > 30).reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="استرداد الرسوم الحكومية" crumbs={[{ label: "الحسابات" }, { label: "الرسوم الحكومية" }]}
        actions={<Link href="/accounts/bank" className="btn-secondary">مطابقة كشف البنك</Link>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-neutral-500">بانتظار الاسترداد</div><div className="mt-1 text-2xl font-bold text-amber-700">{formatSAR(total)}</div><div className="text-xs text-neutral-500">{rows.length} رسوم — {groups.length} عميل</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">أقدم من 30 يوماً</div><div className={`mt-1 text-2xl font-bold ${old ? "text-rose-700" : ""}`}>{formatSAR(old)}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">استُرد خلال 30 يوماً</div><div className="mt-1 text-2xl font-bold text-emerald-700">{formatSAR(Number(recent._sum.amount ?? 0))}</div><div className="text-xs text-neutral-500">{recent._count} رسوم</div></div>
      </div>
      <p className="text-xs text-neutral-500">تُسجَّل الرسوم من صفحة المعاملة («الرسوم الحكومية»، الدافع: المكتب). تظهر للعميل في كشف حسابه ورسالة التذكير، وتُسترد تلقائياً عند مطابقة تحويله من كشف البنك.</p>

      {groups.length === 0 ? <p className="card p-6 text-center text-sm text-neutral-500">لا توجد رسوم بانتظار الاسترداد.</p> : groups.map((g) => (
        <div key={g.client.id} className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link href={`/accounts/statements/${g.client.id}`} className="link font-semibold">{g.client.name}</Link>
              <span className="text-sm text-neutral-500"> — {g.rows.length} رسوم · أقدمها منذ {g.oldest} يوماً</span>
            </div>
            <div className="flex items-center gap-4">
              <b>{formatSAR(g.total)}</b>
              {edit && <ConfirmForm action={markFeesReimbursed} fields={{ clientId: g.client.id }} confirm={`تسجيل استرداد كل رسوم ${g.client.name} (${formatSAR(g.total)})؟`} label="استُردت كلها" className="text-xs text-emerald-700 hover:underline" />}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="table min-w-[640px]">
              <thead><tr><th>المعاملة</th><th>الشركة</th><th>رقم سداد</th><th>تاريخ الدفع</th><th>المبلغ</th><th></th></tr></thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/requests/all/${r.transaction.id}`} className="link" dir="ltr">{txNumber(r.transaction.number)}</Link> {r.transaction.title}</td>
                    <td>{r.transaction.company.name}</td>
                    <td dir="ltr" className="text-right">{r.sadadNo ?? "—"}</td>
                    <td className="whitespace-nowrap">{formatDate(r.paidAt)} <span className={`text-xs ${days(r.paidAt) > 30 ? "text-rose-700" : "text-neutral-500"}`}>({days(r.paidAt)} يوماً)</span></td>
                    <td className="whitespace-nowrap font-semibold">{formatSAR(r.amount)}</td>
                    <td>{edit && <ConfirmForm action={markFeesReimbursed} fields={{ id: r.id }} confirm="تسجيل استرداد هذا الرسم من العميل؟" label="استُردت" className="text-xs text-emerald-700 hover:underline" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
