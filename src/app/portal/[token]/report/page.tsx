// بوابة العميل: التقرير الشهري — ما أُنجز خلال الشهر، والملخص المالي، والتراخيص القريبة من الانتهاء (قابل للطباعة)
import Link from "next/link";
import { CheckCircle2, FileChartColumn, Hourglass, Layers, PlayCircle } from "lucide-react";
import PrintButton from "@/components/PrintButton";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { balanceOf, num } from "@/lib/invoices";
import { licenseWallet } from "@/lib/license-wallet";
import { portalT } from "@/lib/portal-i18n";
import { DAY_MS, currentMonthKey, monthBounds, riyadhToday } from "@/lib/time";

export async function generateMetadata() { return { title: (await portalT()).t.titles.report }; }

const OFFSET = 3 * 3600_000;
const shift = (key: string, n: number) => { const [y, m] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };

export default async function PortalReport({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ m?: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.rep;
  const cur = currentMonthKey();
  const months = Array.from({ length: 13 }, (_, i) => shift(cur, -i)); // الشهر الحالي وآخر 12 شهراً
  const m = (await searchParams).m;
  const month = m && months.includes(m) ? m : shift(cur, -1); // الافتراضي: الشهر الماضي المكتمل
  const { start, end } = monthBounds(month);
  const ts = { gte: new Date(start.getTime() - OFFSET), lt: new Date(end.getTime() - OFFSET) }; // حدود الشهر بتوقيت السعودية
  const today = riyadhToday();
  const txW = portalTxWhere(client.id);
  const txSel = { id: true, number: true, title: true, createdAt: true, stageChangedAt: true, company: { select: { name: true } } } as const;

  const [opened, done, openNow, waitingNow, issued, paid, dueInv, fees, cos] = await Promise.all([
    db.transaction.findMany({ where: { ...txW, createdAt: ts }, orderBy: { createdAt: "asc" }, select: txSel }),
    db.transaction.findMany({ where: { ...txW, stage: { kind: "DONE" }, stageChangedAt: ts }, orderBy: { stageChangedAt: "asc" }, select: txSel }),
    db.transaction.count({ where: { ...txW, stage: { kind: "OPEN" } } }),
    db.transaction.count({ where: { ...txW, stage: { kind: "OPEN" }, waitingSince: { not: null } } }),
    db.invoice.aggregate({ where: { clientId: client.id, kind: "INVOICE", status: { not: "DRAFT" }, issueDate: { gte: start, lt: end } }, _sum: { total: true }, _count: true }),
    db.invoicePayment.aggregate({ where: { invoice: { clientId: client.id }, paidOn: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
    db.invoice.findMany({ where: { clientId: client.id, status: "ISSUED", kind: "INVOICE" }, select: { total: true, paid: true, credited: true, debited: true } }),
    db.txPayment.findMany({ where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId: client.id } } }, select: { amount: true } }),
    db.company.findMany({
      where: { id: { in: client.companies.map((c) => c.id) } },
      include: { compliance: true, documents: { where: { type: { in: ["CR", "BALADY_LICENSE", "ZAKAT_CERT", "VAT_CERT", "NATIONAL_ADDRESS", "OTHER_LICENSE", "CERTIFICATE"] } }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, createdAt: true } } },
    }),
  ]);
  const balance = fees.reduce((s, x) => s + num(x.amount), 0) + dueInv.reduce((s, i) => s + Math.max(0, balanceOf(i)), 0);
  const horizon = new Date(today.getTime() + 60 * DAY_MS);
  const lic = cos
    .flatMap((co) => licenseWallet(co, co.compliance, co.documents, today).cards.map((c) => ({ co: co.name, ...c })))
    .filter((c) => c.expiryDate && c.expiryDate <= horizon)
    .sort((a, b) => a.expiryDate!.getTime() - b.expiryDate!.getTime());

  const kpis = [
    { label: t.kOpened, value: opened.length, Icon: PlayCircle },
    { label: t.kDone, value: done.length, Icon: CheckCircle2 },
    { label: t.kOpen, value: openNow, Icon: Layers },
    { label: t.kWaiting, value: waitingNow, Icon: Hourglass },
  ];
  const TxTable = ({ rows, date }: { rows: typeof opened; date: "createdAt" | "stageChangedAt" }) =>
    rows.length === 0 ? <p className="text-sm text-neutral-500">{t.noneTx}</p> : (
      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full text-sm">
          <thead className="bg-[#f6f1e4] text-start text-xs text-[#34405a]">
            <tr><th className="p-2 text-start">{t.cols.no}</th><th className="p-2 text-start">{t.cols.title}</th><th className="p-2 text-start">{t.cols.date}</th></tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id} className="border-t border-neutral-100">
                <td className="whitespace-nowrap p-2" dir="ltr"><Link href={portalHref(token, `/tx/${x.id}`)} className="hover:underline print:no-underline">{txNumber(x.number)}</Link></td>
                <td className="min-w-40 p-2">{x.title}<span className="block text-xs text-neutral-500">{x.company.name}</span></td>
                <td className="whitespace-nowrap p-2 text-neutral-600">{f.date(x[date])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><FileChartColumn size={22} aria-hidden="true" /> {t.title} — {f.month(month)}</h1>
          <p className="mt-1 text-sm text-neutral-600">{t.forClient} {client.name}</p>
          <p className="mt-1 text-sm text-neutral-600 print:hidden">{t.intro}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <form className="flex items-end gap-2">
            <label className="text-sm"><span className="mb-1 block text-xs text-neutral-500">{t.month}</span>
              <select name="m" defaultValue={month} className="input !py-1.5">
                {months.map((k) => <option key={k} value={k}>{f.month(k)}</option>)}
              </select>
            </label>
            <button className="btn-secondary !py-1.5">{t.show}</button>
          </form>
          <PrintButton label={t.print} />
        </div>
      </div>
      {month === cur && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t.partial}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 p-4">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500"><k.Icon size={15} aria-hidden="true" /> {k.label}</div>
            <div className="mt-1 text-2xl font-bold text-[#0d1a3d]">{k.value}</div>
          </div>
        ))}
      </div>

      <section className="space-y-2" aria-labelledby="done-h">
        <h2 id="done-h" className="font-bold">{t.done}</h2>
        <TxTable rows={done} date="stageChangedAt" />
      </section>
      <section className="space-y-2" aria-labelledby="open-h">
        <h2 id="open-h" className="font-bold">{t.opened}</h2>
        <TxTable rows={opened} date="createdAt" />
      </section>

      <section className="space-y-2 break-inside-avoid" aria-labelledby="fin-h">
        <h2 id="fin-h" className="font-bold">{t.finance}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 p-4"><div className="text-xs text-neutral-500">{t.issued} ({issued._count})</div><div className="mt-1 text-lg font-bold">{f.sar(issued._sum.total ?? 0)}</div></div>
          <div className="rounded-2xl border border-neutral-200 p-4"><div className="text-xs text-neutral-500">{t.paid} ({paid._count})</div><div className="mt-1 text-lg font-bold text-emerald-700">{f.sar(paid._sum.amount ?? 0)}</div></div>
          <div className="rounded-2xl bg-[#0d1a3d] p-4 text-white"><div className="text-xs text-white/75">{t.balance}</div><div className="mt-1 text-lg font-bold">{f.sar(balance)}</div></div>
        </div>
      </section>

      <section className="space-y-2 break-inside-avoid" aria-labelledby="lic-h">
        <h2 id="lic-h" className="font-bold">{t.lic}</h2>
        {lic.length === 0 ? <p className="text-sm text-neutral-500">{t.noLic}</p> : (
          <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            {lic.map((c) => (
              <li key={`${c.co}-${c.key}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span><b>{T.licTitle(c.key, c.title)}</b> — {c.co}</span>
                <span className={c.expiryDate! < today ? "font-semibold text-rose-700" : "text-amber-800"}>{c.expiryDate! < today ? `${t.expired} · ` : ""}{f.date(c.expiryDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-neutral-500">{t.generated(f.dateTime(new Date()))}</p>
    </div>
  );
}
