import Link from "next/link";
import { notFound } from "next/navigation";
import DateField from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DEBIT_NATURE, SOURCE_LABELS, TYPE_LABELS, jvNumber, sourceHref, syncLedger } from "@/lib/ledger";
import { dateKey } from "@/lib/time";
import LedgerTabs, { amt } from "../../tabs";
import { periodOf } from "../../period";

export const dynamic = "force-dynamic";

// الأستاذ العام لحساب: الرصيد الافتتاحي ثم كل سطر بالرصيد الجاري
export default async function AccountLedgerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireSection("accounts");
  const { id } = await params;
  const sp = await searchParams;
  const { from, to, query } = periodOf(sp);
  await syncLedger();
  const account = await db.ledgerAccount.findUnique({ where: { id }, include: { parent: { select: { name: true } } } });
  if (!account || account.isGroup) notFound();
  const nat = DEBIT_NATURE[account.type] ? 1 : -1;
  const [before, lines] = await Promise.all([
    db.journalLine.aggregate({ where: { accountId: id, entry: { date: { lt: from } } }, _sum: { debit: true, credit: true } }),
    db.journalLine.findMany({
      where: { accountId: id, entry: { date: { gte: from, lte: to } } },
      orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }],
      take: 2000,
      select: { id: true, debit: true, credit: true, note: true, entry: { select: { id: true, number: true, date: true, memo: true, source: true, sourceId: true } } },
    }),
  ]);
  const c = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  const opening = nat * (c(before._sum.debit) - c(before._sum.credit));
  let run = opening, td = 0, tc = 0;
  const rows = lines.map((l) => {
    const d = c(l.debit), cr = c(l.credit);
    td += d; tc += cr; run += nat * (d - cr);
    return { ...l, d, cr, run };
  });

  return (
    <div className="space-y-6">
      <PageHeader title={`${account.code} — ${account.name}`} crumbs={[{ label: "الحسابات" }, { label: "ميزان المراجعة", href: `/accounts/ledger${query}` }, { label: "الأستاذ العام" }]} />
      <LedgerTabs active="" query={query} />
      <p className="text-sm text-neutral-600">{TYPE_LABELS[account.type]}{account.parent ? ` · ضمن «${account.parent.name}»` : ""} · الطبيعة {nat > 0 ? "مدينة" : "دائنة"}</p>
      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">من</span><DateField name="from" defaultValue={dateKey(from)} /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">إلى</span><DateField name="to" defaultValue={dateKey(to)} /></label>
        <button className="btn-primary">عرض</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[820px] text-sm">
          <thead><tr><th>التاريخ</th><th>القيد</th><th>البيان</th><th>المصدر</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr></thead>
          <tbody>
            <tr className="bg-neutral-50"><td>{formatDate(from)}</td><td></td><td className="font-semibold">رصيد افتتاحي</td><td></td><td></td><td></td><td dir="ltr" className="font-semibold">{amt(opening, false)}</td></tr>
            {rows.map((r) => {
              const href = sourceHref(r.entry.source, r.entry.sourceId);
              return (
                <tr key={r.id}>
                  <td>{formatDate(r.entry.date)}</td>
                  <td className="font-mono text-xs"><Link href={`/accounts/ledger/journal?q=${r.entry.number}`} className="link">{jvNumber(r.entry.number)}</Link></td>
                  <td>{href ? <Link href={href} className="link">{r.entry.memo}</Link> : r.entry.memo}{r.note && <span className="text-xs text-neutral-500"> — {r.note}</span>}</td>
                  <td className="text-xs text-neutral-500">{SOURCE_LABELS[r.entry.source]}</td>
                  <td dir="ltr">{amt(r.d)}</td><td dir="ltr">{amt(r.cr)}</td><td dir="ltr">{amt(r.run, false)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr className="font-bold"><td colSpan={4}>المجموع والرصيد الختامي</td><td dir="ltr">{amt(td, false)}</td><td dir="ltr">{amt(tc, false)}</td><td dir="ltr">{amt(run, false)}</td></tr></tfoot>
        </table>
      </div>
      {lines.length === 2000 && <p className="text-xs text-amber-700">عُرضت أول 2000 حركة — ضيّق الفترة.</p>}
    </div>
  );
}
