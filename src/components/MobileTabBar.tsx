"use client";

// شريط تنقل سفلي على الجوال: أهم الوجهات بلمسة إبهام، و«القائمة» تفتح الدرج الكامل
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarCheck, ClipboardList, Home, LayoutGrid, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = { home: Home, today: CalendarCheck, tx: ClipboardList, clients: Users, bell: Bell };
export type TabItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number };

export default function MobileTabBar({ items }: { items: TabItem[] }) {
  const pathname = usePathname();
  const isOn = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  return (
    <nav className="m-tabbar" aria-label="التنقل السريع">
      {items.map((t) => {
        const Icon = ICONS[t.icon];
        return (
          <Link key={t.href} href={t.href} prefetch={false} aria-current={isOn(t.href) ? "page" : undefined}>
            <span className="m-tab-ic"><Icon size={21} aria-hidden="true" /></span>
            {t.label}
            {!!t.badge && <span className="m-badge">{t.badge > 99 ? "99+" : t.badge}</span>}
          </Link>
        );
      })}
      <a href="#menu" onClick={(e) => { e.preventDefault(); window.dispatchEvent(new Event("ngt:open-menu")); }}>
        <span className="m-tab-ic"><LayoutGrid size={21} aria-hidden="true" /></span>
        المزيد
      </a>
    </nav>
  );
}
