import Link from "next/link";
import type { NotificationKind } from "@prisma/client";
import { CheckCheck, Smartphone } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { KindIcon, timeAgo } from "@/components/notification-ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { KIND_LABELS } from "@/lib/notifications";
import { markAllNotificationsRead } from "./actions";
import OpenNotification from "./OpenNotification";

// تجميع الإشعارات حسب اليوم بتوقيت السعودية: اليوم، أمس، هذا الأسبوع، أقدم
function groupByDay<T extends { createdAt: Date }>(items: T[]): [string, T[]][] {
  const day = (d: Date) => Math.floor((d.getTime() + 3 * 3600000) / 86400000);
  const today = day(new Date());
  const out = new Map<string, T[]>();
  for (const n of items) {
    const diff = today - day(n.createdAt);
    const label = diff <= 0 ? "اليوم" : diff === 1 ? "أمس" : diff < 7 ? "هذا الأسبوع" : diff < 30 ? "هذا الشهر" : "أقدم";
    out.set(label, [...(out.get(label) ?? []), n]);
  }
  return [...out];
}

export const metadata = { title: "الإشعارات" };
const PAGE = 30;

type SP = { unread?: string; kind?: string; page?: string };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const kind = sp.kind && sp.kind in KIND_LABELS ? (sp.kind as NotificationKind) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { userId: user.id, ...(sp.unread ? { readAt: null } : {}), ...(kind ? { kind } : {}) };

  const [items, total, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { actor: { select: { name: true } } } }),
    db.notification.count({ where }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    const m = { unread: sp.unread, kind, ...o };
    Object.entries(m).forEach(([k, v]) => v && p.set(k, String(v)));
    const s = p.toString();
    return s ? `/notifications?${s}` : "/notifications";
  };
  const chip = (label: string, href: string, on: boolean) => (
    <Link href={href} className={`rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{label}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإشعارات"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإشعارات" }]}
        actions={<>
          <Link href="/notifications/mobile" className="btn-secondary"><Smartphone size={16} aria-hidden="true" /> إشعارات الجوال</Link>
          {unread > 0 && (
            <form action={markAllNotificationsRead}>
              <button className="btn-secondary"><CheckCheck size={16} /> تحديد الكل كمقروء ({unread})</button>
            </form>
          )}
        </>}
      />

      <div className="flex flex-wrap gap-2">
        {chip("الكل", qs({ unread: undefined, page: undefined }), !sp.unread)}
        {chip(`غير المقروءة${unread ? ` (${unread})` : ""}`, qs({ unread: "1", page: undefined }), !!sp.unread)}
        <span className="mx-1 w-px bg-white/15" aria-hidden="true" />
        {chip("كل الأنواع", qs({ kind: undefined, page: undefined }), !kind)}
        {(Object.keys(KIND_LABELS) as NotificationKind[]).map((k) => (
          <span key={k}>{chip(KIND_LABELS[k], qs({ kind: k, page: undefined }), kind === k)}</span>
        ))}
      </div>

      <div className="card p-0 overflow-hidden">
        {items.length === 0 ? (
          <p className="p-8 text-center text-neutral-500">{sp.unread ? "لا توجد إشعارات غير مقروءة" : "لا توجد إشعارات"}</p>
        ) : (
          groupByDay(items).map(([label, group]) => (
          <section key={label} aria-label={label}>
          <h2 className="nt-day"><span>{label}</span><small>{group.length}</small></h2>
          <ul className="divide-y divide-neutral-100">
            {group.map((n) => (
              <li key={n.id}>
                <OpenNotification id={n.id} href={n.href} unread={!n.readAt}
                  className={`flex gap-3 px-5 py-4 hover:bg-neutral-50 ${n.readAt ? "" : "bg-amber-50/60"}`}>
                  <KindIcon kind={n.kind} />
                  <span className="flex-1 min-w-0">
                    <span className={`block text-sm leading-6 ${n.readAt ? "text-neutral-700" : "font-semibold text-navy-900"}`}>{n.title}</span>
                    {n.body && <span className="block text-sm text-neutral-500 mt-0.5 whitespace-pre-line">{n.body}</span>}
                    <span className="block text-xs text-neutral-400 mt-1">
                      {KIND_LABELS[n.kind]} · <time dateTime={n.createdAt.toISOString()} title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt.toISOString())}</time>
                    </span>
                  </span>
                  {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="غير مقروء" />}
                </OpenNotification>
              </li>
            ))}
          </ul>
          </section>
          ))
        )}
      </div>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm text-navy-100" aria-label="الصفحات">
          {page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn-secondary">السابق</Link>}
          <span className="tabular-nums">صفحة {page} من {pages}</span>
          {page < pages && <Link href={qs({ page: String(page + 1) })} className="btn-secondary">التالي</Link>}
        </nav>
      )}
      <p className="text-xs text-navy-200">تُحذف الإشعارات المقروءة تلقائياً بعد 180 يوماً.</p>
    </div>
  );
}
