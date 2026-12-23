import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import EmployeeAvatar, { photoUrl } from "@/components/EmployeeAvatar";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

// ضغط العمل على الفريق: شريط لكل معاملة جارية من فتحها إلى موعدها، مجمّعة حسب المسؤول — يوضح مين مضغوط ومين عنده مساحة
const BEFORE = 7, AFTER = 28; // الأيام المعروضة قبل اليوم وبعده

export default async function WorkloadPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const user = await requireSection("requests");
  const sp = await searchParams;
  const today = riyadhToday();
  const start = new Date(today.getTime() - BEFORE * DAY_MS);
  const days = BEFORE + AFTER + 1;
  const end = new Date(start.getTime() + days * DAY_MS);

  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { stage: { kind: "OPEN" } }, sp.mine ? { assigneeId: user.id } : {}] },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }], take: 800,
    select: {
      id: true, number: true, title: true, createdAt: true, dueDate: true, waitingSince: true,
      company: { select: { name: true } },
      assignee: { select: { id: true, name: true, employee: { select: { id: true, photoKey: true, photoUpdatedAt: true } } } },
    },
  });

  type Row = { id: string; name: string; photo: string | null; items: typeof txs };
  const map = new Map<string, Row>();
  for (const t of txs) {
    const k = t.assignee?.id ?? "-";
    if (!map.has(k)) map.set(k, { id: k, name: t.assignee?.name ?? "بلا مسؤول", photo: t.assignee?.employee ? photoUrl(t.assignee.employee) : null, items: [] });
    map.get(k)!.items.push(t);
  }
  const rows = [...map.values()].sort((a, b) => (a.id === "-" ? 1 : b.id === "-" ? -1 : b.items.length - a.items.length));
  const max = Math.max(1, ...rows.map((r) => r.items.length));
  const dayOf = (d: Date) => Math.floor((d.getTime() - start.getTime()) / DAY_MS);
  const ticks = Array.from({ length: days }, (_, i) => new Date(start.getTime() + i * DAY_MS));
  const dayLabel = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", timeZone: "UTC" });
  const monLabel = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { month: "short", timeZone: "UTC" });

  return (
    <div className="space-y-6">
      <PageHeader title="ضغط العمل على الفريق" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "ضغط العمل" }]}
        actions={<Link href={sp.mine ? "/requests/workload" : "/requests/workload?mine=1"} className="btn-secondary">{sp.mine ? "كل الفريق" : "معاملاتي فقط"}</Link>} />

      <div className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-neutral-600">
          <span>كل شريط = معاملة جارية، من يوم فتحها إلى موعدها.</span>
          <span className="flex items-center gap-1.5"><i className="wl-key is-ok" /> في الموعد</span>
          <span className="flex items-center gap-1.5"><i className="wl-key is-near" /> موعدها خلال 3 أيام</span>
          <span className="flex items-center gap-1.5"><i className="wl-key is-late" /> متأخرة</span>
          <span className="flex items-center gap-1.5"><i className="wl-key is-wait" /> بانتظار العميل</span>
          <span className="flex items-center gap-1.5"><i className="wl-key is-none" /> بلا موعد</span>
        </div>
        {rows.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500" data-empty="1">لا معاملات جارية.</p> : (
          <div className="wl overflow-x-auto" style={{ "--days": days } as React.CSSProperties}>
            <div className="wl-grid">
              <div className="wl-head wl-person">المسؤول</div>
              <div className="wl-head wl-days" dir="ltr">
                {ticks.map((d, i) => (
                  <span key={i} className={`${i === BEFORE ? "is-today" : ""} ${d.getUTCDay() === 5 || d.getUTCDay() === 6 ? "is-weekend" : ""}`}>
                    {d.getUTCDate() === 1 || i === 0 ? <b>{monLabel.format(d)}</b> : null}{dayLabel.format(d)}
                  </span>
                ))}
              </div>
              {rows.map((r) => (
                <div key={r.id} className="contents">
                  <div className="wl-person">
                    <EmployeeAvatar name={r.name} size="sm" photo={r.photo} />
                    <span className="min-w-0">
                      <b className="block truncate text-sm">{r.name}</b>
                      <span className="wl-load"><i style={{ width: `${(r.items.length / max) * 100}%` }} /></span>
                      {(() => { const lateN = r.items.filter((t) => t.dueDate && t.dueDate < today && !t.waitingSince).length; return (
                        <span className="wl-chips"><span className="wl-chip">{r.items.length} معاملة</span>{lateN > 0 && <span className="wl-chip is-late">{lateN} متأخرة</span>}</span>
                      ); })()}
                    </span>
                  </div>
                  <div className="wl-lane" dir="ltr">
                    <span className="wl-today" style={{ left: `calc(${BEFORE} * 100% / var(--days))` }} aria-hidden="true" />
                    {r.items.map((t) => {
                      const s0 = Math.max(0, dayOf(t.createdAt));
                      const due = t.dueDate ?? new Date(today.getTime() + 2 * DAY_MS);
                      const e0 = Math.min(days - 1, Math.max(s0, dayOf(due)));
                      const late = !!t.dueDate && t.dueDate < today && !t.waitingSince;
                      const near = !!t.dueDate && !late && t.dueDate.getTime() - today.getTime() <= 3 * DAY_MS;
                      const tone = t.waitingSince ? "wait" : !t.dueDate ? "none" : late ? "late" : near ? "near" : "ok";
                      const lateEnd = late ? BEFORE : e0;
                      return (
                        <Link key={t.id} href={`/requests/all/${t.id}`} className={`wl-bar is-${tone}`} data-no-peek=""
                          style={{ left: `calc(${s0} * 100% / var(--days))`, width: `calc(${Math.max(1, (late ? lateEnd : e0) - s0 + 1)} * 100% / var(--days))` }}
                          title={`${txNumber(t.number)} · ${t.title} — ${t.company.name}${t.dueDate ? ` · الموعد ${formatDate(t.dueDate)}` : " · بلا موعد"}`}>
                          <span dir="rtl">{t.title}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-3 text-[11.5px] text-neutral-500">يعرض الأيام من {formatDate(start)} إلى {formatDate(new Date(end.getTime() - DAY_MS))}. المعاملات الأقدم تبدأ من أول الجدول، والمتأخرة يمتد شريطها حتى اليوم.</p>
      </div>
    </div>
  );
}
