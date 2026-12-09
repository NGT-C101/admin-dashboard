import Link from "next/link";
import type { Prisma, PrContentStatus } from "@prisma/client";
import { CalendarCheck, ChevronLeft, ChevronRight, ClipboardList, Megaphone, PartyPopper, Send } from "lucide-react";
import { CampaignForm, ContentForm } from "@/components/pr/CampaignForms";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import Tabs from "@/components/ui/Tabs";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  CAMPAIGN_VIEW_LABELS, CAMPAIGN_VIEW_STYLES, CONTENT_STATUS_COLORS, CONTENT_STATUS_LABELS, CONTENT_STATUS_STYLES, CONTENT_TYPE_LABELS,
  EVENT_VIEW_STYLES, PLATFORM_COLORS, PLATFORM_LABELS, SAUDI_OCCASIONS, campaignNumber, campaignView, contentNumber, eventView,
} from "@/lib/pr";
import { DAY_MS, currentMonthKey, dateKey, monthBounds, monthLabel, riyadhHM, riyadhToday } from "@/lib/time";

export const metadata = { title: "الحملات وتقويم المحتوى" };
type SP = { tab?: string; m?: string; f?: string; q?: string; new?: string; occasion?: string; date?: string };

const H3 = 3 * 3600_000;
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const CONTENT_FILTERS: [string, string][] = [["review", "بانتظار الاعتماد"], ["active", "قيد العمل"], ["mine", "المسندة إليّ"], ["published", "المنشورة"], ["all", "الكل"]];
const ACTIVE: PrContentStatus[] = ["IDEA", "DRAFT", "RETURNED", "IN_REVIEW", "APPROVED"];

function Dots({ platforms }: { platforms: (keyof typeof PLATFORM_LABELS)[] }) {
  return (
    <span className="inline-flex shrink-0 gap-0.5" title={platforms.map((p) => PLATFORM_LABELS[p]).join("، ")}>
      {platforms.map((p) => <span key={p} className="size-2 rounded-full ring-1 ring-white/60" style={{ background: PLATFORM_COLORS[p] }} />)}
    </span>
  );
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const sp = await searchParams;
  const tab = ["calendar", "content", "campaigns"].includes(sp.tab ?? "") ? sp.tab! : "calendar";
  const today = riyadhToday();
  const now = new Date();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? sp.m! : currentMonthKey();
  const { start, end } = monthBounds(month);
  const thisMonth = monthBounds(currentMonthKey());

  const [reviewCount, scheduled, publishedMonth, campaignsOpen, users, campaignOpts] = await Promise.all([
    db.prContent.count({ where: { status: "IN_REVIEW" } }),
    db.prContent.count({ where: { status: { in: ACTIVE }, publishAt: { gte: now, lt: new Date(now.getTime() + 30 * DAY_MS) } } }),
    db.prContent.count({ where: { status: "PUBLISHED", publishedAt: { gte: new Date(thisMonth.start.getTime() - H3), lt: new Date(thisMonth.end.getTime() - H3) } } }),
    db.prCampaign.count({ where: { status: { in: ["PLANNED", "ACTIVE"] } } }),
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.prCampaign.findMany({ where: { status: { in: ["PLANNED", "ACTIVE"] } }, orderBy: { startDate: "desc" }, select: { id: true, name: true } }) : [],
  ]);
  const overdue = await db.prContent.count({ where: { status: { in: ACTIVE }, publishAt: { lt: now } } });

  const tabs = [
    { key: "calendar", label: "تقويم المحتوى" },
    { key: "content", label: "المواد", count: reviewCount || undefined },
    { key: "campaigns", label: "الحملات", count: campaignsOpen || undefined },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="الحملات وتقويم المحتوى" crumbs={[{ label: "العلاقات العامة", href: "/pr" }, { label: "الحملات وتقويم المحتوى" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="بانتظار الاعتماد" value={reviewCount} tone={reviewCount ? "text-gold-300" : "text-white"} icon={ClipboardList} />
        <Kpi label="مجدولة خلال 30 يوماً" value={scheduled} tone="text-sky-300" icon={CalendarCheck} hint={overdue ? `${overdue} تجاوزت موعد نشرها` : undefined} />
        <Kpi label="نُشرت هذا الشهر" value={publishedMonth} tone="text-emerald-300" icon={Send} />
        <Kpi label="حملات مفتوحة" value={campaignsOpen} tone="text-white" icon={Megaphone} />
      </div>
      <Tabs base="/pr/campaigns" current={tab} tabs={tabs} />
      {tab === "calendar" && <Calendar month={month} start={start} end={end} today={today} edit={edit} />}
      {tab === "content" && <ContentTab sp={sp} userId={user.id} edit={edit} manage={manage} users={users} campaigns={campaignOpts} reviewCount={reviewCount} />}
      {tab === "campaigns" && <CampaignsTab edit={edit} users={users} today={today} q={sp.q?.trim()} />}
    </div>
  );
}

// ===== التقويم الشهري =====
async function Calendar({ month, start, end, today, edit }: { month: string; start: Date; end: Date; today: Date; edit: boolean }) {
  const from = new Date(start.getTime() - H3), to = new Date(end.getTime() - H3);
  const [contents, events, ideas] = await Promise.all([
    db.prContent.findMany({
      where: { publishAt: { gte: from, lt: to }, status: { not: "CANCELLED" } }, orderBy: { publishAt: "asc" },
      select: { id: true, title: true, status: true, platforms: true, publishAt: true, occasion: true },
    }),
    db.prEvent.findMany({ where: { startAt: { gte: from, lt: to }, status: { not: "CANCELLED" } }, orderBy: { startAt: "asc" }, select: { id: true, title: true, startAt: true, endAt: true, status: true } }),
    db.prContent.findMany({ where: { publishAt: null, status: { in: ACTIVE } }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, title: true, status: true, platforms: true } }),
  ]);
  const y = start.getUTCFullYear(), mo = start.getUTCMonth() + 1;
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  const lead = start.getUTCDay();
  type Day = { key: string; n: number; contents: typeof contents; events: typeof events; occasions: string[] };
  const grid: Day[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(start.getTime() + i * DAY_MS);
    return { key: dateKey(d), n: i + 1, contents: [], events: [], occasions: SAUDI_OCCASIONS.filter((o) => o.m === mo && o.d === i + 1).map((o) => o.name) };
  });
  const dayOf = (d: Date) => new Date(d.getTime() + H3).getUTCDate() - 1;
  for (const c of contents) grid[dayOf(c.publishAt!)]?.contents.push(c);
  for (const e of events) grid[dayOf(e.startAt)]?.events.push(e);
  const todayKey = dateKey(today);
  const shift = (k: number) => { const d = new Date(Date.UTC(y, mo - 1 + k, 1)); return dateKey(d).slice(0, 7); };
  const occasionHref = (name: string, key: string) => `/pr/campaigns?tab=content&new=1&occasion=${encodeURIComponent(name)}&date=${key}T10:00`;

  const Items = ({ d, compact }: { d: Day; compact?: boolean }) => (
    <>
      {d.occasions.map((o) => {
        const has = d.contents.some((c) => c.occasion?.includes(o));
        return (
          <div key={o} className="flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
            <PartyPopper size={12} className="shrink-0" /> <span className="truncate">{o}</span>
            {edit && !has && <Link href={occasionHref(o, d.key)} className="ms-auto shrink-0 font-normal underline">+ محتوى</Link>}
          </div>
        );
      })}
      {d.events.map((e) => (
        <Link key={e.id} href={`/pr/events/${e.id}`} className={`block truncate rounded-md px-1.5 py-0.5 text-[11px] ring-1 ${EVENT_VIEW_STYLES[eventView(e)]}`}>
          فعالية: {e.title}
        </Link>
      ))}
      {d.contents.map((c) => (
        <Link key={c.id} href={`/pr/campaigns/content/${c.id}`} title={`${c.title} — ${CONTENT_STATUS_LABELS[c.status]}`}
          className="flex items-center gap-1 rounded-md border-s-4 bg-neutral-50 px-1.5 py-0.5 text-[11px] ring-1 ring-neutral-200 hover:bg-neutral-100"
          style={{ borderInlineStartColor: CONTENT_STATUS_COLORS[c.status] }}>
          <span className="shrink-0 text-neutral-500" dir="ltr">{riyadhHM(c.publishAt!)}</span>
          <span className={`truncate ${c.status === "PUBLISHED" ? "" : "font-semibold"}`}>{c.title}</span>
          {!compact && <span className="ms-auto"><Dots platforms={c.platforms} /></span>}
          {compact && <span className="ms-auto shrink-0 text-neutral-500">{CONTENT_STATUS_LABELS[c.status]}</span>}
        </Link>
      ))}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/pr/campaigns?m=${shift(-1)}`} className="btn-secondary !px-2.5" aria-label="الشهر السابق"><ChevronRight size={18} /></Link>
        <h2 className="min-w-36 text-center font-display text-lg font-bold">{monthLabel(month)}</h2>
        <Link href={`/pr/campaigns?m=${shift(1)}`} className="btn-secondary !px-2.5" aria-label="الشهر التالي"><ChevronLeft size={18} /></Link>
        {month !== currentMonthKey() && <Link href="/pr/campaigns" className="text-sm link">الشهر الحالي</Link>}
        <div className="ms-auto flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600">
          {(["IDEA", "DRAFT", "IN_REVIEW", "APPROVED", "PUBLISHED", "RETURNED"] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: CONTENT_STATUS_COLORS[s] }} />{CONTENT_STATUS_LABELS[s]}</span>
          ))}
        </div>
      </div>

      {/* شبكة الشهر (الشاشات المتوسطة فأكبر) */}
      <div className="card hidden overflow-hidden p-0 md:block">
        <div className="grid grid-cols-7 border-b border-neutral-200 bg-neutral-50 text-center text-xs font-semibold text-neutral-600">
          {WEEKDAYS.map((w) => <div key={w} className="py-2">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} className="min-h-28 border-b border-s border-neutral-100 bg-neutral-50/50" />)}
          {grid.map((d) => (
            <div key={d.key} className={`min-h-28 min-w-0 space-y-1 border-b border-s border-neutral-100 p-1.5 ${d.key === todayKey ? "bg-gold-500/10" : ""}`}>
              <div className={`text-xs ${d.key === todayKey ? "inline-flex size-6 items-center justify-center rounded-full bg-gold-500 font-bold text-navy-950" : "text-neutral-500"}`}>{d.n}</div>
              <Items d={d} />
            </div>
          ))}
        </div>
      </div>

      {/* جدول أعمال الشهر (الجوال) */}
      <div className="card divide-y divide-neutral-100 p-0 md:hidden">
        {grid.filter((d) => d.contents.length || d.events.length || d.occasions.length).map((d) => (
          <div key={d.key} className={`flex gap-3 p-3 ${d.key === todayKey ? "bg-gold-500/10" : ""}`}>
            <div className="w-12 shrink-0 text-center">
              <div className="stat-value text-xl leading-none">{d.n}</div>
              <div className="text-[11px] text-neutral-500">{WEEKDAYS[new Date(`${d.key}T00:00:00Z`).getUTCDay()]}</div>
            </div>
            <div className="min-w-0 flex-1 space-y-1"><Items d={d} compact /></div>
          </div>
        ))}
        {!contents.length && !events.length && <p className="p-6 text-center text-sm text-neutral-500">لا يوجد محتوى مجدول هذا الشهر</p>}
      </div>

      {ideas.length > 0 && (
        <section className="card p-4 space-y-2">
          <h3 className="font-semibold">أفكار ومواد بلا موعد نشر</h3>
          <ul className="flex flex-wrap gap-2">
            {ideas.map((c) => (
              <li key={c.id}>
                <Link href={`/pr/campaigns/content/${c.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-neutral-50 px-3 py-1 text-xs ring-1 ring-neutral-200 hover:bg-neutral-100">
                  <span className="size-2 rounded-full" style={{ background: CONTENT_STATUS_COLORS[c.status] }} />{c.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ===== المواد =====
async function ContentTab({ sp, userId, edit, manage, users, campaigns, reviewCount }: {
  sp: SP; userId: string; edit: boolean; manage: boolean; users: { id: string; name: string }[]; campaigns: { id: string; name: string }[]; reviewCount: number;
}) {
  const q = sp.q?.trim();
  const f = CONTENT_FILTERS.some(([k]) => k === sp.f) ? sp.f! : manage && reviewCount ? "review" : "active";
  const where = ({
    review: { status: "IN_REVIEW" }, active: { status: { in: ACTIVE } }, mine: { assigneeId: userId, status: { in: ACTIVE } },
    published: { status: "PUBLISHED" }, all: {},
  } satisfies Record<string, Prisma.PrContentWhereInput>)[f as "all"] as Prisma.PrContentWhereInput;
  const ar = await arLookup(q, ["PrContent"]);
  const num = Number(q?.replace(/\D/g, "") || 0);
  const search: Prisma.PrContentWhereInput = q ? { OR: [
    { title: { contains: q, mode: "insensitive" } }, { occasion: { contains: q, mode: "insensitive" } }, ...arIn(ar, "PrContent"),
    ...(num ? [{ number: num }] : []),
  ] } : {};
  const rows = await db.prContent.findMany({
    where: { AND: [where, search] }, take: 300,
    orderBy: f === "published" ? { publishedAt: "desc" } : [{ publishAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    include: { assignee: { select: { name: true } }, campaign: { select: { id: true, name: true } } },
  });
  const now = new Date();
  const chip = (k: string, l: string) => (
    <Link key={k} href={`/pr/campaigns?tab=content&f=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );
  const isNew = sp.new === "1";
  return (
    <div className="space-y-4">
      {edit && (
        <Collapsible label={isNew && sp.occasion ? `إضافة محتوى لمناسبة ${sp.occasion}` : "إضافة مادة إلى التقويم"} defaultOpen={isNew}>
          <ContentForm users={users} campaigns={campaigns}
            defaults={isNew ? { occasion: sp.occasion?.slice(0, 150), date: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(sp.date ?? "") ? sp.date : undefined } : undefined} />
        </Collapsible>
      )}
      <div className="flex flex-wrap gap-2">{CONTENT_FILTERS.map(([k, l]) => chip(k, k === "review" && reviewCount ? `${l} (${reviewCount})` : l))}</div>
      <SearchBox placeholder="عنوان المادة أو المناسبة أو رقمها" defaultValue={q}><input type="hidden" name="tab" value="content" /><input type="hidden" name="f" value={f} /></SearchBox>
      <div className="card overflow-x-auto p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد مواد</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr><th className="p-3 text-start">المادة</th><th className="p-3 text-start">موعد النشر</th><th className="p-3 text-start">المسؤول</th><th className="p-3 text-start">الحالة</th></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((c) => {
                const late = c.publishAt && c.publishAt < now && ACTIVE.includes(c.status);
                return (
                  <tr key={c.id}>
                    <td className="p-3">
                      <Link href={`/pr/campaigns/content/${c.id}`} className="font-semibold text-navy-900 hover:underline">{c.title}</Link>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        <span dir="ltr">{contentNumber(c.number)}</span> · {CONTENT_TYPE_LABELS[c.type]} <Dots platforms={c.platforms} />
                        {c.campaign && <span>· {c.campaign.name}</span>}
                      </div>
                    </td>
                    <td className={`p-3 text-xs ${late ? "font-semibold text-rose-600" : "text-neutral-600"}`}>
                      {c.status === "PUBLISHED" && c.publishedAt ? `نُشرت ${formatDate(c.publishedAt)}` : c.publishAt ? formatDateTime(c.publishAt) : "—"}{late && " (متأخرة)"}
                    </td>
                    <td className="p-3 text-xs text-neutral-600">{c.assignee?.name ?? "—"}</td>
                    <td className="p-3"><Badge className={CONTENT_STATUS_STYLES[c.status]}>{CONTENT_STATUS_LABELS[c.status]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ===== الحملات =====
async function CampaignsTab({ edit, users, today, q }: { edit: boolean; users: { id: string; name: string }[]; today: Date; q?: string }) {
  const ar = await arLookup(q, ["PrCampaign"]);
  const campaigns = await db.prCampaign.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, ...arIn(ar, "PrCampaign")] } : {},
    orderBy: [{ startDate: "desc" }], take: 200,
    include: { owner: { select: { name: true } }, contents: { select: { status: true } } },
  });
  return (
    <div className="space-y-4">
      {edit && <Collapsible label="إضافة حملة"><CampaignForm users={users} /></Collapsible>}
      <SearchBox placeholder="اسم الحملة" defaultValue={q}><input type="hidden" name="tab" value="campaigns" /></SearchBox>
      {campaigns.length === 0 ? <p className="card p-8 text-center text-neutral-500">لا توجد حملات</p> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {campaigns.map((c) => {
            const v = campaignView(c, today);
            const pub = c.contents.filter((x) => x.status === "PUBLISHED").length;
            const total = c.contents.filter((x) => x.status !== "CANCELLED").length;
            return (
              <Link key={c.id} href={`/pr/campaigns/${c.id}`} className="card block space-y-2 p-4 transition hover:ring-2 hover:ring-gold-400">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-navy-900">{c.name}</div>
                    <div className="text-xs text-neutral-500"><span dir="ltr">{campaignNumber(c.number)}</span> · {formatDate(c.startDate)}{c.endDate ? ` — ${formatDate(c.endDate)}` : ""}</div>
                  </div>
                  <Badge className={CAMPAIGN_VIEW_STYLES[v]}>{CAMPAIGN_VIEW_LABELS[v]}</Badge>
                </div>
                {c.goal && <p className="line-clamp-2 text-sm text-neutral-600">{c.goal}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
                  {c.channels.length > 0 && <Dots platforms={c.channels} />}
                  <span>المواد المنشورة {pub}/{total}</span>
                  {c.budget && <span>الميزانية {formatSAR(c.budget)}</span>}
                  {c.owner && <span>· {c.owner.name}</span>}
                </div>
                {total > 0 && <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((pub / total) * 100)}%` }} /></div>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

