// وارد الإدارات: ما أُسند لي ولإدارتي من المعاملات (تحويل أو طلب داخلي)، وما أرسلته أنا
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import Badge from "@/components/ui/Badge";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { HANDOFF_KIND_LABELS, HANDOFF_STATUS_LABELS, HANDOFF_STATUS_STYLES, handoffNumber } from "@/lib/handoff-labels";
import { inboxWhere, orgScope } from "@/lib/handoffs";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "وارد الإدارات" };

type Tab = "inbox" | "mine" | "sent" | "closed" | "all";

export default async function HandoffsPage({ searchParams }: { searchParams: Promise<{ tab?: string; section?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await orgScope(user.employeeId);
  const inbox = inboxWhere(user, scope);
  const seeAll = user.isAdmin || can(user, "requests", "MANAGE");
  const tab: Tab = (["inbox", "mine", "sent", "closed", "all"] as const).includes(sp.tab as Tab) && (sp.tab !== "all" || seeAll) ? (sp.tab as Tab) : "inbox";
  const today = riyadhToday();
  const sec = sp.section ? { sectionId: sp.section } : {};

  const whereOf = (t: Tab): Prisma.TxHandoffWhereInput => {
    switch (t) {
      case "inbox": return { AND: [inbox, { status: "OPEN" }, sec] };
      case "mine": return { AND: [{ assigneeId: user.id, status: "OPEN" }, sec] };
      case "sent": return { AND: [{ createdById: user.id }, sec] };
      case "closed": return { AND: [inbox, { status: { not: "OPEN" } }, sec] };
      case "all": return sec;
    }
  };
  const [rows, counts, sections] = await Promise.all([
    db.txHandoff.findMany({
      where: whereOf(tab), orderBy: tab === "inbox" || tab === "mine" ? [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] : { createdAt: "desc" }, take: 300,
      select: {
        id: true, number: true, kind: true, status: true, task: true, dueDate: true, createdAt: true, auto: true,
        section: { select: { name: true } }, unit: { select: { name: true } }, assignee: { select: { name: true } }, createdBy: { select: { name: true } },
        transaction: { select: { number: true, title: true } },
      },
    }),
    Promise.all((["inbox", "mine", "sent"] as const).map((t) => db.txHandoff.count({ where: { AND: [whereOf(t), t === "sent" ? { status: "OPEN" } : {}] } }))),
    seeAll || scope.managedSections.size ? db.orgSection.findMany({ where: seeAll ? {} : { id: { in: [...scope.managedSections] } }, orderBy: { order: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const tabs: [Tab, string, number?][] = [["inbox", "وارد إدارتي", counts[0]], ["mine", "المسند إليّ", counts[1]], ["sent", "ما أرسلته", counts[2]], ["closed", "المنجز والمغلق"], ...(seeAll ? [["all", "كل الإسنادات"] as [Tab, string]] : [])];
  const q = (t: Tab, s?: string) => `?${new URLSearchParams({ ...(t !== "inbox" ? { tab: t } : {}), ...(s ? { section: s } : {}) })}`;

  return (
    <div className="space-y-6">
      <PageHeader title="وارد الإدارات" subtitle="المعاملات المحوّلة والطلبات الداخلية بين أقسام المنصة"
        actions={<Link href="/handoffs/report" className="btn-secondary">تقرير الإسناد</Link>} />
      <nav className="ng-tabs" aria-label="التبويبات">
        {tabs.map(([k, l, c]) => (
          <Link key={k} href={q(k, sp.section)} aria-current={tab === k ? "page" : undefined} className={`ng-tab ${tab === k ? "is-on" : ""}`}>
            {l}{c !== undefined && <span className="ng-count">{c}</span>}
          </Link>
        ))}
      </nav>
      {sections.length > 0 && (
        <form className="flex flex-wrap items-center gap-2">
          {tab !== "inbox" && <input type="hidden" name="tab" value={tab} />}
          <select name="section" defaultValue={sp.section ?? ""} className="input w-auto" aria-label="القسم">
            <option value="">كل الأقسام</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="btn-secondary">عرض</button>
        </form>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[960px]">
          <thead><tr><th>الرقم</th><th>النوع</th><th>المعاملة</th><th>المطلوب</th><th>إلى</th><th>لدى</th><th>من</th><th>الموعد</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-neutral-500">{tab === "inbox" ? "لا يوجد ما ينتظر إدارتك" : "لا توجد إسنادات"}</td></tr>}
            {rows.map((h) => {
              const late = h.status === "OPEN" && h.dueDate && h.dueDate < today;
              return (
                <tr key={h.id}>
                  <td><Link href={`/handoffs/${h.id}`} className="link font-semibold" dir="ltr">{handoffNumber(h.number)}</Link></td>
                  <td className="whitespace-nowrap">{HANDOFF_KIND_LABELS[h.kind]}{h.auto && <div className="text-xs text-neutral-500">تلقائي</div>}</td>
                  <td><span dir="ltr" className="text-xs text-neutral-500">{txNumber(h.transaction.number)}</span><div className="max-w-56 truncate">{h.transaction.title}</div></td>
                  <td><div className="line-clamp-2 max-w-64 text-sm">{h.task ?? "—"}</div></td>
                  <td className="whitespace-nowrap">{h.section.name}{h.unit && <div className="text-xs text-neutral-500">{h.unit.name}</div>}</td>
                  <td className="whitespace-nowrap">{h.assignee?.name ?? <span className="text-amber-700">لم يُستلم</span>}</td>
                  <td className="whitespace-nowrap">{h.createdBy.name}<div className="text-xs text-neutral-500">{formatDate(h.createdAt)}</div></td>
                  <td className={`whitespace-nowrap ${late ? "font-semibold text-rose-700" : ""}`}>{h.dueDate ? formatDate(h.dueDate) : "—"}{late && <div className="text-xs">متأخر</div>}</td>
                  <td><Badge className={HANDOFF_STATUS_STYLES[h.status]}>{HANDOFF_STATUS_LABELS[h.status]}</Badge></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
