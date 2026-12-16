// تقرير الإسناد بين الإدارات: لكل قسم ما وصله، والمنجز والمتأخر، ومتوسط زمن الرد، والأقسام الأكثر طلباً منه
import Link from "next/link";
import { notFound } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { orgScope } from "@/lib/handoffs";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "تقرير الإسناد بين الإدارات" };

const PERIODS = [30, 90, 365] as const;
const hoursAr = (h: number) => (h < 24 ? `${Math.max(1, Math.round(h))} ساعة` : `${Math.round((h / 24) * 10) / 10} يوم`);

export default async function HandoffReportPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  const scope = await orgScope(user.employeeId);
  const all = user.isAdmin || can(user, "requests", "MANAGE");
  if (!all && scope.managedSections.size === 0 && scope.managedUnits.size === 0) notFound();
  const sp = await searchParams;
  const days = PERIODS.find((d) => String(d) === sp.days) ?? 90;
  const since = new Date(riyadhToday().getTime() - days * 86_400_000);
  const today = riyadhToday();

  const managedUnitSections = scope.managedUnits.size
    ? (await db.orgUnit.findMany({ where: { id: { in: [...scope.managedUnits] } }, select: { sectionId: true } })).map((u) => u.sectionId) : [];
  const visible = all ? undefined : [...new Set([...scope.managedSections, ...managedUnitSections])];
  const [sections, rows] = await Promise.all([
    db.orgSection.findMany({ where: visible ? { id: { in: visible } } : {}, orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, handoffDays: true } }),
    db.txHandoff.findMany({
      where: { createdAt: { gte: since }, ...(visible ? { sectionId: { in: visible } } : {}) },
      select: {
        sectionId: true, kind: true, status: true, dueDate: true, createdAt: true, claimedAt: true, closedAt: true,
        createdBy: { select: { employee: { select: { orgDepartment: true, orgUnit: { select: { section: { select: { name: true } } } } } } } },
      },
    }),
  ]);

  const stats = sections.map((s) => {
    const list = rows.filter((r) => r.sectionId === s.id);
    const done = list.filter((r) => r.status === "DONE");
    const open = list.filter((r) => r.status === "OPEN");
    const timed = done.filter((r) => r.closedAt);
    const avgH = timed.length ? timed.reduce((a, r) => a + (r.closedAt!.getTime() - r.createdAt.getTime()) / 3_600_000, 0) / timed.length : null;
    const claimed = list.filter((r) => r.claimedAt);
    const claimH = claimed.length ? claimed.reduce((a, r) => a + (r.claimedAt!.getTime() - r.createdAt.getTime()) / 3_600_000, 0) / claimed.length : null;
    const withDue = done.filter((r) => r.dueDate && r.closedAt);
    const onTime = withDue.length ? Math.round((withDue.filter((r) => r.closedAt! < new Date(r.dueDate!.getTime() + 86_400_000)).length / withDue.length) * 100) : null;
    const from = new Map<string, number>();
    for (const r of list) {
      const n = r.createdBy.employee?.orgUnit?.section.name ?? r.createdBy.employee?.orgDepartment ?? "خارج الأقسام";
      if (n !== s.name) from.set(n, (from.get(n) ?? 0) + 1);
    }
    return {
      ...s, total: list.length, requests: list.filter((r) => r.kind === "REQUEST").length, transfers: list.filter((r) => r.kind === "TRANSFER").length,
      done: done.length, rejected: list.filter((r) => r.status === "REJECTED").length, open: open.length,
      late: open.filter((r) => r.dueDate && r.dueDate < today).length, avgH, claimH, onTime,
      from: [...from.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    };
  });
  const tot = stats.reduce((a, s) => ({ total: a.total + s.total, open: a.open + s.open, late: a.late + s.late, done: a.done + s.done }), { total: 0, open: 0, late: 0, done: 0 });

  return (
    <div className="space-y-6">
      <PageHeader title="تقرير الإسناد بين الإدارات" crumbs={[{ label: "وارد الإدارات", href: "/handoffs" }, { label: "التقرير" }]} />
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="الفترة">
        {PERIODS.map((d) => (
          <Link key={d} href={`?days=${d}`} aria-current={d === days ? "page" : undefined}
            className={`rounded-full border px-3 py-1.5 ${d === days ? "border-gold-500 bg-gold-500 font-semibold text-navy-950" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
            آخر {d === 365 ? "سنة" : `${d} يوماً`}
          </Link>
        ))}
      </nav>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-dark p-4"><div className="text-sm text-navy-100">إسنادات الفترة</div><div className="stat-value text-white">{tot.total}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">أُنجز</div><div className="stat-value text-white">{tot.done}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">مفتوح الآن</div><div className="stat-value text-white">{tot.open}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">متأخر عن موعده</div><div className={`stat-value ${tot.late ? "text-rose-300" : "text-white"}`}>{tot.late}</div></div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[1000px]">
          <thead><tr><th>القسم</th><th>وصله</th><th>طلبات / تحويلات</th><th>أُنجز</th><th>اعتذار</th><th>مفتوح</th><th>متأخر</th><th>زمن الاستلام</th><th>زمن الإنجاز</th><th>في الموعد</th><th>الأكثر طلباً منه</th></tr></thead>
          <tbody>
            {stats.length === 0 && <tr><td colSpan={11} className="py-8 text-center text-neutral-500">لا توجد أقسام</td></tr>}
            {stats.map((s) => (
              <tr key={s.id}>
                <td className="font-semibold"><Link href={`/org/${s.id}`} className="link">{s.name}</Link>{s.handoffDays && <div className="text-xs font-normal text-neutral-500">المهلة {s.handoffDays} أيام عمل</div>}</td>
                <td className="tabular-nums">{s.total}</td>
                <td className="tabular-nums">{s.requests} / {s.transfers}</td>
                <td className="tabular-nums">{s.done}</td>
                <td className="tabular-nums">{s.rejected}</td>
                <td className="tabular-nums">{s.open}</td>
                <td className={`tabular-nums ${s.late ? "font-bold text-rose-700" : ""}`}>{s.late}</td>
                <td className="whitespace-nowrap">{s.claimH == null ? "—" : hoursAr(s.claimH)}</td>
                <td className="whitespace-nowrap">{s.avgH == null ? "—" : hoursAr(s.avgH)}</td>
                <td className="tabular-nums">{s.onTime == null ? "—" : `${s.onTime}%`}</td>
                <td className="text-xs">{s.from.length ? s.from.map(([n, c]) => `${n} (${c})`).join("، ") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-navy-100">زمن الاستلام: من الإسناد حتى استلامه أو توجيهه لموظف. زمن الإنجاز: من الإسناد حتى الرد بالإنجاز. «في الموعد»: نسبة ما أُنجز حتى نهاية يوم موعده. يرى مدير القسم أقسامه فقط.</p>
    </div>
  );
}
