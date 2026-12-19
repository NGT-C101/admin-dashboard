import Link from "next/link";
import ReminderButton from "@/components/ReminderButton";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { whatsappLink } from "@/lib/clients";
import { COLLECTION_LABELS, collectionBoard, PROMISE_LABELS, PROMISE_STYLES, reminderText } from "@/lib/collections";
import { getCompanyProfile } from "@/lib/company";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

export const dynamic = "force-dynamic";

type SP = { f?: string; mine?: string };
const FILTERS = [
  ["overdue", "المتأخرون"], ["dueToday", "يستحق اليوم"], ["dueWeek", "يستحق خلال 7 أيام"], ["today", "وعود اليوم"], ["broken", "وعود لم تُوفَ"], ["nocontact", "بلا تواصل منذ 7 أيام"], ["dispute", "اعتراضات"], ["all", "كل المستحقات"],
] as const;

// متابعة التحصيل: قائمة يومية بمن يجب التواصل معه بشأن مستحقاته
export default async function CollectionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : "overdue";
  const mine = sp.mine === "1";
  const today = riyadhToday();
  const [all, profile] = await Promise.all([collectionBoard(today), getCompanyProfile()]);
  const edit = can(user, "accounts", "EDIT");
  const week = 7 * 86400000;
  const stale = (r: (typeof all)[number]) => !r.last || today.getTime() - r.last.at.getTime() > week;
  // ما يحين موعده قريباً (فاتورة أو قسط) — للتذكير قبل أن يتأخر
  const nextDue = (r: (typeof all)[number]) => {
    const ds = r.invoices.map((i) => (i.plan ? i.plan.next?.dueOn ?? null : i.dueDate)).filter((d): d is Date => !!d && d >= today);
    return ds.length ? new Date(Math.min(...ds.map((d) => d.getTime()))) : null;
  };
  const dueWithin = (r: (typeof all)[number], days: number) => { const d = nextDue(r); return !!d && d.getTime() <= today.getTime() + days * 86400000; };
  const pick: Record<string, (r: (typeof all)[number]) => boolean> = {
    overdue: (r) => r.overdue > 0,
    dueToday: (r) => dueWithin(r, 0),
    dueWeek: (r) => dueWithin(r, 7),
    today: (r) => r.promise?.state === "TODAY",
    broken: (r) => r.promise?.state === "BROKEN",
    nocontact: (r) => r.overdue > 0 && stale(r) && r.promise?.state !== "UPCOMING",
    dispute: (r) => r.disputed,
    all: () => true,
  };
  const rows = all.filter((r) => pick[f](r) && (!mine || r.managerId === user.id));
  const texts = await Promise.all(rows.map((r) => reminderText(r, today, profile)));
  const sum = (l: typeof all, k: "due" | "overdue") => l.reduce((s, r) => s + r[k], 0);
  const count = (k: string) => all.filter(pick[k]).length;
  const q = (o: Partial<SP>) => `/accounts/collections?${new URLSearchParams({ f, ...(mine ? { mine: "1" } : {}), ...o } as Record<string, string>).toString()}`;

  return (
    <div className="space-y-6">
      <PageHeader title="متابعة التحصيل" crumbs={[{ label: "الحسابات" }, { label: "متابعة التحصيل" }]}
        actions={<Link href="/accounts/payments" className="btn-secondary">أعمار الديون</Link>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="card p-4"><div className="text-xs text-neutral-500">المتأخر سداده</div><div className="mt-1 text-lg font-bold sm:text-2xl text-rose-700">{formatSAR(sum(all, "overdue"))}</div><div className="text-xs text-neutral-500">{count("overdue")} عميل</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">إجمالي المستحقات</div><div className="mt-1 text-lg font-bold sm:text-2xl">{formatSAR(sum(all, "due"))}</div><div className="text-xs text-neutral-500">{all.length} عميل</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">يستحق خلال 7 أيام</div><div className="mt-1 text-lg font-bold sm:text-2xl text-amber-700">{count("dueWeek")}</div><div className="text-xs text-neutral-500">عميل — ذكّرهم قبل التأخر</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">وعود سداد اليوم</div><div className="mt-1 text-lg font-bold sm:text-2xl text-amber-700">{count("today")}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">وعود لم تُوفَ</div><div className="mt-1 text-lg font-bold sm:text-2xl text-rose-700">{count("broken")}</div></div>
      </div>

      <nav className="flex flex-wrap items-center gap-2" aria-label="التصفية">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={q({ f: k })} aria-current={f === k ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${f === k ? "bg-navy-800 text-white ring-navy-800" : "ring-neutral-200 hover:bg-neutral-50"}`}>{l} ({count(k)})</Link>
        ))}
        <Link href={`/accounts/collections?${new URLSearchParams({ f, ...(mine ? {} : { mine: "1" }) }).toString()}`}
          className={`ms-auto rounded-full px-3 py-1.5 text-sm ring-1 ${mine ? "bg-gold-500 text-navy-900 ring-gold-500" : "ring-neutral-200 hover:bg-neutral-50"}`}>عملائي فقط</Link>
      </nav>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>العميل</th><th>المتأخر</th><th>المستحق</th><th>أقدم تأخير</th><th>آخر تواصل</th><th>الوعد</th><th></th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-neutral-500">لا يوجد عملاء في هذا التصنيف</td></tr>}
            {rows.map((r, k) => {
              const wa = whatsappLink(r.phone);
              return (
                <tr key={r.clientId} className="hover:bg-neutral-50">
                  <td>
                    <Link href={`/accounts/statements/${r.clientId}`} className="link font-semibold">{r.name}</Link>
                    <div className="text-xs text-neutral-500">{r.invoices.length} فاتورة{r.managerName ? ` — ${r.managerName}` : ""}</div>
                    {r.disputed && <Badge className="mt-1 bg-rose-50 text-rose-700 ring-rose-200">اعتراض قائم</Badge>}
                  </td>
                  <td className="whitespace-nowrap font-semibold text-rose-700">{r.overdue > 0 ? formatSAR(r.overdue) : "—"}</td>
                  <td className="whitespace-nowrap">{formatSAR(r.due)}</td>
                  <td className="whitespace-nowrap">{r.oldestDays > 0 ? `${r.oldestDays} يوماً` : nextDue(r) ? <span className="text-amber-700">يستحق {formatDate(nextDue(r)!)}</span> : "—"}</td>
                  <td className="text-sm">
                    {r.last ? <>{COLLECTION_LABELS[r.last.kind]}<div className="text-xs text-neutral-500">{formatDateTime(r.last.at)} — {r.last.by}</div></> : <span className="text-amber-700">لم يُتواصل بعد</span>}
                  </td>
                  <td>
                    {r.promise ? <><Badge className={PROMISE_STYLES[r.promise.state]}>{PROMISE_LABELS[r.promise.state]}</Badge><div className="text-xs text-neutral-500">{formatDate(r.promise.on)}{r.promise.amount ? ` — ${formatSAR(r.promise.amount)}` : ""}</div></> : "—"}
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="flex flex-wrap gap-1">
                      {edit && wa && <ReminderButton small clientId={r.clientId} href={`${wa}?text=${encodeURIComponent(texts[k])}`} />}
                      <Link href={`/accounts/statements/${r.clientId}#collection`} className="btn-secondary !px-2 !py-1 !text-xs">تسجيل متابعة</Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">
        «تذكير واتساب» يفتح المحادثة برسالة مهذبة فيها الفواتير المستحقة والحساب البنكي، ويُسجَّل التذكير تلقائياً. سجّل الاتصالات ووعود السداد والاعتراضات من كشف حساب العميل؛ يصل تنبيه لفريق الحسابات ولمسؤول العميل يوم موعد السداد، وإن مرّ دون دفعة.
      </p>
    </div>
  );
}
