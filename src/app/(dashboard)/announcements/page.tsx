import Link from "next/link";
import type { AnnouncementCategory, Prisma } from "@prisma/client";
import { Plus } from "lucide-react";
import { AnnouncementCard } from "@/components/announcements/AnnouncementParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import {
  ANNOUNCEMENT_LIST_INCLUDE, CATEGORY_LABELS, canPublish, getAnnouncementSettings, pendingAckWhere, unreadWhere, userDepartment, visibleWhere,
} from "@/lib/announcements";
import { arIn, arLookup } from "@/lib/ar-search";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { updateAnnouncementSettings } from "./actions";

export const metadata = { title: "الإعلانات" };
type SP = { view?: string; cat?: string; q?: string };

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const publisher = canPublish(user);
  const dept = await userDepartment(user);
  const view = ["unread", "ack", "scheduled", "archived"].includes(sp.view ?? "") ? sp.view! : "all";
  const cat = sp.cat && sp.cat in CATEGORY_LABELS ? (sp.cat as AnnouncementCategory) : undefined;
  const q = sp.q?.trim();
  const ar = await arLookup(q, ["Announcement"]);

  const base: Prisma.AnnouncementWhereInput =
    view === "unread" ? unreadWhere(user, dept)
    : view === "ack" ? pendingAckWhere(user, dept)
    : view === "scheduled" && publisher ? { archivedAt: null, publishAt: { gt: new Date() } }
    : view === "archived" && publisher ? { archivedAt: { not: null } }
    : visibleWhere(user, dept, { includeScheduled: publisher });
  const where: Prisma.AnnouncementWhereInput = {
    AND: [base, cat ? { category: cat } : {}, q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { body: { contains: q, mode: "insensitive" } }, ...arIn(ar, "Announcement")] } : {}],
  };

  const [items, unread, needAck, settings, audience] = await Promise.all([
    db.announcement.findMany({ where, include: { ...ANNOUNCEMENT_LIST_INCLUDE, reads: { where: { userId: user.id }, select: { ackAt: true } } }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], take: 100 }),
    db.announcement.count({ where: unreadWhere(user, dept) }),
    db.announcement.count({ where: pendingAckWhere(user, dept) }),
    publisher ? getAnnouncementSettings() : null,
    publisher ? db.user.findMany({ where: { active: true }, select: { employee: { select: { orgDepartment: true } } } }) : [],
  ]);
  // إحصاءات الناشر: الجمهور، القراءة، الإقرار
  const ids = items.map((a) => a.id);
  const ackCounts = publisher && ids.length
    ? new Map((await db.announcementRead.groupBy({ by: ["announcementId"], where: { announcementId: { in: ids }, ackAt: { not: null } }, _count: true })).map((r) => [r.announcementId, r._count]))
    : new Map<string, number>();
  const audienceOf = (deps: string[]) => (deps.length ? audience.filter((u) => u.employee?.orgDepartment && deps.includes(u.employee.orgDepartment)).length : audience.length);

  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    Object.entries({ view: view === "all" ? undefined : view, cat, q, ...o }).forEach(([k, v]) => v && p.set(k, String(v)));
    const s = p.toString();
    return s ? `/announcements?${s}` : "/announcements";
  };
  const chip = (label: string, href: string, on: boolean) => (
    <Link href={href} className={`rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="الإعلانات" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإعلانات" }]}
        actions={publisher && <Link href="/announcements/new" className="btn-primary"><Plus size={16} aria-hidden="true" /> إعلان جديد</Link>} />

      <div className="flex flex-wrap gap-2">
        {chip("الكل", qs({ view: undefined }), view === "all")}
        {chip(`غير المقروءة${unread ? ` (${unread})` : ""}`, qs({ view: "unread" }), view === "unread")}
        {chip(`بانتظار إقراري${needAck ? ` (${needAck})` : ""}`, qs({ view: "ack" }), view === "ack")}
        {publisher && chip("المجدولة", qs({ view: "scheduled" }), view === "scheduled")}
        {publisher && chip("المؤرشفة", qs({ view: "archived" }), view === "archived")}
        <span className="mx-1 w-px bg-white/15" aria-hidden="true" />
        {chip("كل التصنيفات", qs({ cat: undefined }), !cat)}
        {(Object.keys(CATEGORY_LABELS) as AnnouncementCategory[]).map((c) => <span key={c}>{chip(CATEGORY_LABELS[c], qs({ cat: c }), cat === c)}</span>)}
      </div>
      <SearchBox placeholder="ابحث في عناوين الإعلانات ونصوصها" defaultValue={q}>
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        {cat && <input type="hidden" name="cat" value={cat} />}
      </SearchBox>

      <div className="card p-0 overflow-hidden">
        {items.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد إعلانات</p> : (
          <ul className="divide-y divide-neutral-100">
            {items.map((a) => (
              <AnnouncementCard key={a.id} a={a} read={a.reads.length > 0} acked={!!a.reads[0]?.ackAt}
                stats={publisher ? { audience: audienceOf(a.departments), reads: a._count.reads, acks: ackCounts.get(a.id) ?? 0 } : undefined} />
            ))}
          </ul>
        )}
      </div>

      {publisher && settings && (
        <Collapsible label="التهاني التلقائية">
          <ActionForm action={updateAnnouncementSettings} submitLabel="حفظ" resetOnSuccess={false}>
            <p className="text-sm text-neutral-600">تُنشر تلقائياً صباح اليوم نفسه وتظهر في الرئيسية لمدة 3 أيام (من بيانات ملفات الموظفين).</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="welcome" defaultChecked={settings.welcome} className="size-4 accent-brand-600" /> ترحيب بالموظف الجديد في يوم التحاقه (مع إشعار للجميع)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="anniversary" defaultChecked={settings.anniversary} className="size-4 accent-brand-600" /> تهنئة بذكرى سنوات الخدمة</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="birthday" defaultChecked={settings.birthday} className="size-4 accent-brand-600" /> تهنئة بعيد الميلاد</label>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
