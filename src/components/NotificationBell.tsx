"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { playSound } from "@/lib/sound";
import { Bell, CheckCheck } from "lucide-react";
import { markAllNotificationsRead, markNotificationRead } from "@/app/(dashboard)/notifications/actions";
import { KindIcon, timeAgo } from "./notification-ui";

type Item = { id: string; kind: string; title: string; body: string | null; href: string; read: boolean; at: string; actor: string | null };

const POLL_MS = 60_000;

export default function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ unread: number; items: Item[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // اهتزاز الجرس عند زيادة غير المقروء (ليس عند أول تحميل)
  const prevUnread = useRef<number | null>(null);
  const [ring, setRing] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        setData(d);
        // رقم على أيقونة التطبيق المثبّت = الإشعارات غير المقروءة
        const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
        if (typeof d?.unread === "number") (d.unread > 0 ? nav.setAppBadge?.(d.unread) : nav.clearAppBadge?.())?.catch(() => {});
      }
    } catch { /* الشبكة غير متاحة مؤقتاً */ }
  }, []);

  // تحديث عند التنقل، وعند العودة للنافذة، وكل دقيقة أثناء ظهور الصفحة
  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") load(); };
    const id = setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => { clearInterval(id); window.removeEventListener("focus", tick); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const unread = data?.unread ?? 0;
  useEffect(() => {
    if (!data) return;
    if (prevUnread.current !== null && data.unread > prevUnread.current) { setRing((r) => r + 1); playSound("notify"); }
    prevUnread.current = data.unread;
  }, [data]);

  async function openItem(n: Item) {
    setOpen(false);
    if (!n.read) {
      setData((d) => d && { unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) });
      markNotificationRead(n.id).catch(() => {});
    }
    router.push(n.href);
  }
  async function readAll() {
    setData((d) => d && { unread: 0, items: d.items.map((x) => ({ ...x, read: true })) });
    await markAllNotificationsRead().catch(() => {});
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => { setOpen((o) => !o); if (!open) load(); }}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? `الإشعارات، ${unread} غير مقروءة` : "الإشعارات"}
        className="ng-top-btn focus-visible:outline-2 focus-visible:outline-gold-500"
      >
        <Bell key={ring} size={19} className={ring ? "fx-bell" : undefined} />
        {unread > 0 && (
          <span key={`b${ring}`} className="fx-badge absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-brand-600 text-white text-[11px] font-bold leading-5 text-center tabular-nums ring-2 ring-navy-950" aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fx-drop-in bg-white fixed inset-x-4 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-12 z-50 sm:w-96 rounded-2xl shadow-2xl shadow-navy-950/40 ring-1 ring-black/5 overflow-hidden text-neutral-800">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-neutral-100">
            <div className="font-semibold text-navy-900">الإشعارات</div>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs text-brand-700 hover:underline">
                <CheckCheck size={14} /> تحديد الكل كمقروء
              </button>
            )}
          </div>
          <ul className="max-h-[min(26rem,70vh)] overflow-y-auto divide-y divide-neutral-100">
            {!data && <li className="px-4 py-6 text-sm text-neutral-500 text-center">جارٍ التحميل…</li>}
            {data && data.items.length === 0 && <li className="px-4 py-8 text-sm text-neutral-500 text-center">لا توجد إشعارات</li>}
            {data?.items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => openItem(n)}
                  className={`w-full text-right flex gap-3 px-4 py-3 hover:bg-neutral-50 focus-visible:bg-neutral-50 outline-none ${n.read ? "" : "bg-amber-50/60"}`}>
                  <KindIcon kind={n.kind} />
                  <span className="flex-1 min-w-0">
                    <span className={`block text-sm leading-6 ${n.read ? "text-neutral-700" : "font-semibold text-navy-900"}`}>{n.title}</span>
                    {n.body && <span className="block text-xs text-neutral-500 line-clamp-2 mt-0.5">{n.body}</span>}
                    <span className="block text-[11px] text-neutral-400 mt-1">{timeAgo(n.at)}</span>
                  </span>
                  {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="غير مقروء" />}
                </button>
              </li>
            ))}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block text-center text-sm font-semibold text-brand-700 py-3 border-t border-neutral-100 hover:bg-neutral-50">
            عرض كل الإشعارات
          </Link>
        </div>
      )}
    </div>
  );
}
