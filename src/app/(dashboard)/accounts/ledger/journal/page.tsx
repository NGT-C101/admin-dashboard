import Link from "next/link";
import type { JournalSource, Prisma } from "@prisma/client";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import LockedChip from "@/components/ui/LockedChip";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { SOURCE_LABELS, jvNumber, sourceHref, syncLedger } from "@/lib/ledger";
import { dateKey, riyadhToday } from "@/lib/time";
import { deleteManualEntry } from "../../ledger-actions";
import { pendingDeletionIds } from "@/lib/deletion";
import LedgerTabs, { amt } from "../tabs";
import ManualEntryForm from "./ManualEntryForm";

export const dynamic = "force-dynamic";

type SP = { source?: string; month?: string; q?: string; page?: string };
const PER = 40;

// دفتر اليومية: كل القيود (الآلية واليدوية) بسطورها، والقيد اليدوي للمدير
export default async function JournalPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const manage = can(user, "accounts", "MANAGE");
  const sp = await searchParams;
  const lock = await lockedThrough();
  await syncLedger();
  const source = sp.source && sp.source in SOURCE_LABELS ? (sp.source as JournalSource) : undefined;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : "";
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.JournalEntryWhereInput = {
    ...(source ? { source } : {}),
    ...(month ? { date: { gte: new Date(`${month}-01T00:00:00Z`), lt: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)) } } : {}),
    ...(q ? (/^(JV-)?\d+$/i.test(q) ? { number: Number(q.replace(/\D/g, "")) } : { memo: { contains: q, mode: "insensitive" } }) : {}),
  };
  const [entries, count, accounts] = await Promise.all([
    db.journalEntry.findMany({
      where, orderBy: [{ date: "desc" }, { number: "desc" }], skip: (page - 1) * PER, take: PER,
      include: { lines: { include: { account: { select: { id: true, code: true, name: true } } } }, createdBy: { select: { name: true } } },
    }),
    db.journalEntry.count({ where }),
    manage ? db.ledgerAccount.findMany({ where: { isGroup: false, active: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }) : Promise.resolve([]),
  ]);
  const pendingDel = await pendingDeletionIds("journal", entries.filter((e) => e.source === "MANUAL").map((e) => e.id));
  const c = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  const qs = (p: number) => `?${new URLSearchParams({ ...(source ? { source } : {}), ...(month ? { month } : {}), ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="دفتر اليومية" crumbs={[{ label: "الحسابات" }, { label: "القيود", href: "/accounts/ledger" }, { label: "دفتر اليومية" }]} />
      <LedgerTabs active="/accounts/ledger/journal" />

      {manage && (
        <div className="card p-4">
          <Collapsible label="قيد يدوي جديد">
            <div className="pt-3"><ManualEntryForm accounts={accounts.map((a) => ({ id: a.id, label: `${a.code} — ${a.name}` }))} today={dateKey(riyadhToday())} /></div>
            <p className="mt-2 text-xs text-neutral-500">أمثلة: <b>قيد افتتاحي</b> (البنك والصندوق مدين / رأس المال دائن)، <b>رسوم بنكية</b> (مصروف رسوم بنكية مدين / البنك دائن)، <b>سداد التأمينات</b> (التأمينات المستحقة مدين / البنك دائن). القيود الآلية لا تُعدَّل هنا — عدّل المستند نفسه.</p>
          </Collapsible>
        </div>
      )}

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">المصدر</span>
          <select name="source" defaultValue={source ?? ""} className="input"><option value="">الكل</option>{Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="month" defaultValue={month} allowEmpty /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">بحث</span><input name="q" defaultValue={q} className="input" placeholder="رقم القيد أو البيان" /></label>
        <button className="btn-primary">عرض</button>
      </form>

      <p className="text-sm text-neutral-500">{count} قيد</p>
      <div className="space-y-3">
        {entries.length === 0 && <p className="card p-6 text-center text-sm text-neutral-500">لا توجد قيود.</p>}
        {entries.map((e) => {
          const href = sourceHref(e.source, e.sourceId);
          const total = e.lines.reduce((s, l) => s + c(l.debit), 0);
          return (
            <div key={e.id} className="card p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-mono font-semibold">{jvNumber(e.number)}</span> · {formatDate(e.date)} · {href ? <Link href={href} className="link">{e.memo}</Link> : e.memo}
                  <span className="ms-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">{SOURCE_LABELS[e.source]}</span>
                  {e.createdBy && <span className="text-xs text-neutral-500"> · {e.createdBy.name}</span>}
                </div>
                <div className="flex items-center gap-3"><b dir="ltr">{amt(total, false)}</b>
                  {isLocked(lock, e.date) ? <LockedChip /> : pendingDel.has(e.id) ? <Link href="/approvals/deletions" prefetch={false} className="del-pending">بانتظار موافقة الحذف</Link> : manage && e.source === "MANUAL" && <ConfirmForm action={deleteManualEntry} fields={{ id: e.id }} confirm={`حذف القيد ${jvNumber(e.number)}؟`} label="حذف" className="text-xs text-rose-700 hover:underline" />}
                </div>
              </div>
              <table className="table text-sm">
                <thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th><th>ملاحظة</th></tr></thead>
                <tbody>
                  {e.lines.sort((a, b) => c(b.debit) - c(a.debit)).map((l) => (
                    <tr key={l.id}>
                      <td className={c(l.credit) ? "ps-8" : ""}><Link href={`/accounts/ledger/account/${l.account.id}`} className="link">{l.account.code} — {l.account.name}</Link></td>
                      <td dir="ltr">{amt(c(l.debit))}</td><td dir="ltr">{amt(c(l.credit))}</td><td className="text-xs text-neutral-500">{l.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {count > PER && (
        <div className="flex justify-center gap-3 text-sm">
          {page > 1 && <Link href={qs(page - 1)} className="btn-secondary">السابق</Link>}
          <span className="self-center">صفحة {page} من {Math.ceil(count / PER)}</span>
          {page * PER < count && <Link href={qs(page + 1)} className="btn-secondary">التالي</Link>}
        </div>
      )}
    </div>
  );
}
