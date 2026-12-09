import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { CalendarDays, ClipboardCheck, Users, Wallet } from "lucide-react";
import { EventForm } from "@/components/pr/EventForms";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime, formatSAR } from "@/lib/format";
import { EVENT_KIND_LABELS, EVENT_VIEW_LABELS, EVENT_VIEW_STYLES, eventNumber, eventView } from "@/lib/pr";
import { DAY_MS, GREGORIAN_MONTHS } from "@/lib/time";

export const metadata = { title: "الفعاليات والمؤتمرات" };
type SP = { f?: string; q?: string };

const FILTERS: [string, string][] = [["upcoming", "القادمة"], ["awaiting", "بانتظار تسجيل النتائج"], ["done", "المنتهية"], ["all", "الكل"]];

export default async function EventsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const now = new Date();
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1) - 3 * 3600_000);
  // بلا موعد نهاية: تُعدّ الفعالية منتهية بعد 6 ساعات من بدايتها (مثل eventView)
  const cut = new Date(now.getTime() - 6 * 3600_000);
  const awaitingWhere: Prisma.PrEventWhereInput = { status: "PLANNED", OR: [{ endAt: { lt: now } }, { endAt: null, startAt: { lt: cut } }] };
  const upcomingWhere: Prisma.PrEventWhereInput = { status: "PLANNED", OR: [{ endAt: { gte: now } }, { endAt: null, startAt: { gte: cut } }] };
  const awaiting = await db.prEvent.count({ where: awaitingWhere });
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : awaiting ? "awaiting" : "upcoming";
  const where = ({
    upcoming: upcomingWhere,
    awaiting: awaitingWhere,
    done: { status: "DONE" },
    all: {},
  } satisfies Record<string, Prisma.PrEventWhereInput>)[f as "all"] as Prisma.PrEventWhereInput;
  const ar = await arLookup(q, ["PrEvent", "PrOrg"]);
  const num = Number(q?.replace(/\D/g, "") || 0);
  const search: Prisma.PrEventWhereInput = q ? { OR: [
    { title: { contains: q, mode: "insensitive" } }, { location: { contains: q, mode: "insensitive" } }, ...arIn(ar, "PrEvent"),
    { org: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "PrOrg", "orgId"), ...(num ? [{ number: num }] : []),
  ] } : {};

  const [events, year, upcoming30, openTasks, users, orgs] = await Promise.all([
    db.prEvent.findMany({
      where: { AND: [where, search] }, orderBy: { startAt: f === "upcoming" ? "asc" : "desc" }, take: 300,
      include: {
        org: { select: { name: true } }, owner: { select: { name: true } },
        _count: { select: { guests: true, team: true } }, tasks: { select: { doneAt: true } },
      },
    }),
    db.prEvent.findMany({ where: { startAt: { gte: yearStart }, status: { not: "CANCELLED" } }, select: { status: true, budget: true, actualCost: true, leads: true } }),
    db.prEvent.count({ where: { status: "PLANNED", startAt: { gte: now, lt: new Date(now.getTime() + 30 * DAY_MS) } } }),
    db.prEventTask.count({ where: { doneAt: null, event: { status: "PLANNED" } } }),
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.prOrg.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const spent = year.reduce((s, e) => s + Number(e.actualCost ?? 0), 0);
  const budget = year.reduce((s, e) => s + Number(e.budget ?? 0), 0);
  const leads = year.reduce((s, e) => s + (e.leads ?? 0), 0);

  const chip = (k: string, l: string) => (
    <Link key={k} href={`/pr/events?f=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="الفعاليات والمؤتمرات" crumbs={[{ label: "العلاقات العامة", href: "/pr" }, { label: "الفعاليات والمؤتمرات" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="فعاليات خلال 30 يوماً" value={upcoming30} tone="text-sky-300" icon={CalendarDays} hint={awaiting ? `${awaiting} بانتظار تسجيل النتائج` : undefined} />
        <Kpi label="مهام مفتوحة للفعاليات" value={openTasks} tone={openTasks ? "text-gold-300" : "text-white"} icon={ClipboardCheck} />
        <Kpi label={`الصرف الفعلي ${now.getUTCFullYear()} (ريال)`} value={Math.round(spent).toLocaleString("en-US")} tone="text-gold-300" icon={Wallet} hint={budget ? `من ميزانية ${formatSAR(budget)}` : undefined} />
        <Kpi label="عملاء محتملون من الفعاليات" value={leads} tone="text-emerald-300" icon={Users} hint={`${year.filter((e) => e.status === "DONE").length} فعالية منتهية هذا العام`} />
      </div>

      {edit && <Collapsible label="إضافة فعالية أو مؤتمر"><EventForm users={users} orgs={orgs} /></Collapsible>}

      <div className="flex flex-wrap gap-2">{FILTERS.map(([k, l]) => chip(k, k === "awaiting" && awaiting ? `${l} (${awaiting})` : l))}</div>
      <SearchBox placeholder="اسم الفعالية أو المكان أو الجهة أو رقمها" defaultValue={q}><input type="hidden" name="f" value={f} /></SearchBox>

      <div className="card p-0">
        {events.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد فعاليات</p> : (
          <ul className="divide-y divide-neutral-100">
            {events.map((e) => {
              const v = eventView(e, now);
              const done = e.tasks.filter((t) => t.doneAt).length;
              const local = new Date(e.startAt.getTime() + 3 * 3600_000);
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="w-24 shrink-0 rounded-xl bg-neutral-50 py-1.5 text-center ring-1 ring-neutral-200">
                    <div className="stat-value text-2xl leading-none">{local.getUTCDate()}</div>
                    <div className="text-[11px] text-neutral-500">{GREGORIAN_MONTHS[local.getUTCMonth()]} {local.getUTCFullYear()}</div>
                  </div>
                  <div className="min-w-56 flex-1">
                    <Link href={`/pr/events/${e.id}`} className="font-semibold text-navy-900 hover:underline">{e.title}</Link>
                    <div className="text-xs text-neutral-500">
                      <span dir="ltr">{eventNumber(e.number)}</span> · {EVENT_KIND_LABELS[e.kind]}{e.org ? ` · ${e.org.name}` : ""}{e.location ? ` · ${e.location}` : ""}
                    </div>
                    <div className="text-xs text-neutral-500">{formatDateTime(e.startAt)}{e.owner ? ` · المسؤول ${e.owner.name}` : ""}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                    {e.tasks.length > 0 && <span>المهام {done}/{e.tasks.length}</span>}
                    {e._count.guests > 0 && <span>الضيوف {e._count.guests}</span>}
                    <Badge className={EVENT_VIEW_STYLES[v]}>{EVENT_VIEW_LABELS[v]}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
