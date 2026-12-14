"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bot, BookUser, Building2, ChevronDown, ClipboardList, Clock, Fingerprint, FolderOpen, Handshake, Award, Inbox, LayoutDashboard, ListChecks, History, UserCircle,
  Megaphone, Menu, Gavel, Target, Settings, Trophy, Tv, Users, Wallet, X, CalendarClock, HandCoins,
  type LucideIcon,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import ShineLogo from "@/components/ui/ShineLogo";
import type { Section } from "@/lib/nav";
import Skyline from "@/components/ui/Skyline";
import { MODULE_COLORS, SECTION_MODULE, moduleOfPath } from "@/lib/module-colors";
import { subIcon } from "@/lib/nav-icons";

// على الشاشات الكبيرة تظهر القائمة شريطًا من الأيقونات فقط، وعلى الجوال درجًا كاملًا بالعناوين
const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

// أيقونة داخل مربع بلون القسم
function Tile({ color, Icon }: { color: string; Icon: LucideIcon }) {
  return (
    <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg text-white shadow-sm lg:size-10 lg:rounded-xl" style={{ background: color }}>
      <Icon className="size-[15px] lg:size-5" />
    </span>
  );
}

const ICONS = {
  users: Users, handshake: Handshake, clipboard: ClipboardList,
  folder: FolderOpen, wallet: Wallet, megaphone: Megaphone, clock: Clock,
};

// ألوان مربعات الروابط العامة
const NEUTRAL = "linear-gradient(135deg,#1f3a5c,#132640)";
const GOLD = "linear-gradient(135deg,#f0d08a,#b8892f)";
const AMBER = "linear-gradient(135deg,#f59e0b,#b45309)";
const ALERT = "linear-gradient(135deg,#3b82f6,#1d4ed8)";

// رابط واحد: أيقونة + عنوان (العنوان مخفي بصريًا في الشريط ويظهر تلميحًا)
type ItemProps = {
  href: string; label: string; Icon: LucideIcon; color?: string; active: boolean; count?: number; countLabel?: string; gold?: boolean;
  cls: (active: boolean) => string; tip: (label: string) => React.HTMLAttributes<HTMLElement>;
};
function Item({ href, label, Icon, color = NEUTRAL, active, count = 0, countLabel, gold, cls, tip }: ItemProps) {
  return (
    <Link href={href} className={cls(active)} aria-current={active ? "page" : undefined} {...tip(count ? `${label} (${count})` : label)}>
      <Tile color={color} Icon={Icon} />
      <span className="lg:sr-only">{label}</span>
      {count > 0 && (
        <span
          className={`mr-auto rounded-full px-2 text-xs font-bold lg:absolute lg:-left-1 lg:-top-1 lg:mr-0 lg:min-w-5 lg:px-1.5 lg:text-center lg:text-[10px] lg:leading-5 lg:ring-2 lg:ring-navy-950 ${gold ? "bg-gold-500 text-navy-950" : "bg-brand-600 text-white"}`}
          aria-label={countLabel}
        >
          {count}
        </span>
      )}
    </Link>
  );
}

type Tip = { label: string; y: number } | null;

export default function Sidebar({ sections, isAdmin, hasEmployee, pendingApprovals = 0, attendancePending = 0, advancesPending = 0, announcementsUnread = 0, teamLead = false }: {
  sections: Section[]; isAdmin: boolean; hasEmployee: boolean; pendingApprovals?: number; attendancePending?: number; advancesPending?: number; announcementsUnread?: number;
  teamLead?: boolean; // مدير مباشر بدون صلاحية على قسم الموظفين
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(pathname.split("/")[1] || null); // القسم المفتوح في درج الجوال
  const [fly, setFly] = useState<string | null>(null); // القسم المفتوح في اللوحة المنبثقة (الشاشات الكبيرة)
  const [tip, setTip] = useState<Tip>(null);

  useEffect(() => {
    if (!fly) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFly(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fly]);

  const linkCls = (active: boolean) =>
    `relative flex items-center gap-3 rounded-xl px-3 min-h-11 text-[15px] transition lg:mx-auto lg:size-12 lg:min-h-0 lg:justify-center lg:gap-0 lg:rounded-2xl lg:px-0 ${
      active
        ? "bg-gradient-to-l from-gold-300 via-gold-500 to-gold-600 text-navy-950 font-bold shadow-lg shadow-gold-700/30 lg:bg-none lg:bg-white/10 lg:shadow-none lg:ring-2 lg:ring-gold-400"
        : "text-navy-100 hover:bg-white/8 hover:text-white lg:hover:bg-white/10"
    }`;

  // تلميح باسم الخدمة عند المرور أو التركيز على الأيقونة
  const tipProps = (label: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onFocus: (e: React.FocusEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onMouseLeave: () => setTip(null),
    onBlur: () => setTip(null),
  });
  function showTip(el: HTMLElement, label: string) {
    if (!isDesktop()) return;
    const r = el.getBoundingClientRect();
    setTip({ label, y: r.top + r.height / 2 });
  }


  const flySection = sections.find((s) => s.slug === fly);
  const secColor = (slug: string) => MODULE_COLORS[SECTION_MODULE[slug] ?? "requests"].solid;

  return (
    <>
      <button
        onClick={() => setMobileOpen(true)}
        className="print:hidden lg:hidden fixed top-3 right-3 z-40 rounded-xl border border-gold-500/40 bg-navy-900 p-2 text-gold-300"
        aria-label="فتح القائمة"
      >
        <Menu size={20} />
      </button>
      {mobileOpen && <div className="lg:hidden fixed inset-0 z-30 bg-black/40" onClick={() => setMobileOpen(false)} />}

      <aside
        className={`shell-dark shell-side print:hidden fixed inset-y-0 right-0 z-40 w-64 lg:w-[84px] backdrop-blur border-l border-white/10 flex flex-col transition-transform lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 h-20 lg:justify-center lg:px-1">
          <Link href="/" className="flex items-center gap-3" aria-label="الرئيسية">
            <ShineLogo src={BRAND.logoOnDark} alt={BRAND.short} width={72} height={40} priority className="h-9 lg:h-8" />
            <span className="text-xs leading-tight text-navy-200 lg:hidden">{BRAND.tagline}</span>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-neutral-400" aria-label="إغلاق">
            <X size={20} />
          </button>
        </div>

        <div className="mx-4 h-px bg-gradient-to-l from-transparent via-gold-500/60 to-transparent lg:mx-3" />

        <nav
          aria-label="القائمة الرئيسية"
          className="rail-scroll flex-1 overflow-y-auto p-3 space-y-1 lg:px-0 lg:py-3 lg:space-y-2"
          onScroll={() => setTip(null)}
          onClick={(e) => (e.target as HTMLElement).closest("a") && setMobileOpen(false)}
        >
          <a href="/office-board" target="_blank" rel="noopener noreferrer" className={linkCls(false)} {...tipProps("شاشة المكتب — تُفتح في نافذة جديدة")}>
            <Tile color={GOLD} Icon={Tv} /> <span className="lg:sr-only">شاشة المكتب</span>
          </a>
          <Item cls={linkCls} tip={tipProps} href="/leaderboard" label="لوحة الشرف" Icon={Trophy} color={AMBER} active={pathname.startsWith("/leaderboard")} />
          <Item cls={linkCls} tip={tipProps} href="/" label="الرئيسية" Icon={LayoutDashboard} active={pathname === "/"} />
          {hasEmployee && <Item cls={linkCls} tip={tipProps} href="/me" label="خدماتي" Icon={UserCircle} active={pathname === "/me"} />}
          {hasEmployee && <Item cls={linkCls} tip={tipProps} href="/attendance/mine" label="حضوري وطلباتي" Icon={Fingerprint} active={pathname === "/attendance/mine"} />}
          <Item cls={linkCls} tip={tipProps} href="/directory" label="دليل الموظفين" Icon={BookUser} active={pathname === "/directory"} />
          <Item cls={linkCls} tip={tipProps} href="/announcements" label="الإعلانات" Icon={Megaphone} color={MODULE_COLORS.announcements.solid} active={pathname.startsWith("/announcements")}
            count={announcementsUnread} countLabel={`${announcementsUnread} غير مقروء`} gold />
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/performance" label="تقييم أداء فريقي" Icon={Award} active={pathname.startsWith("/employees/performance")} />}
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/discipline" label="مخالفات فريقي" Icon={Gavel} active={pathname.startsWith("/employees/discipline")} />}
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/goals" label="أهداف فريقي" Icon={Target} active={pathname.startsWith("/employees/goals")} />}
          {pendingApprovals > 0 && <Item cls={linkCls} tip={tipProps} href="/employees/leaves" label="طلبات بانتظار موافقتي" Icon={Inbox} color={ALERT} active={pathname === "/employees/leaves"} count={pendingApprovals} />}
          {advancesPending > 0 && <Item cls={linkCls} tip={tipProps} href="/employees/advances?tab=queue" label="سلف بانتظار قراري" Icon={HandCoins} color={ALERT} active={pathname === "/employees/advances"} count={advancesPending} />}
          {attendancePending > 0 && <Item cls={linkCls} tip={tipProps} href="/attendance/requests" label="طلبات حضور بانتظار موافقتي" Icon={CalendarClock} color={ALERT} active={pathname === "/attendance/requests"} count={attendancePending} />}

          <div className="hidden lg:block mx-4 my-2 h-px bg-white/10" aria-hidden="true" />

          {sections.map((s) => {
            const Icon = ICONS[s.icon];
            const expanded = open === s.slug;
            const inside = pathname === `/${s.slug}` || pathname.startsWith(`/${s.slug}/`);
            return (
              <div key={s.slug}>
                <button
                  data-sec={s.slug}
                  aria-expanded={expanded || fly === s.slug}
                  onClick={() => {
                    setTip(null);
                    if (isDesktop()) setFly(fly === s.slug ? null : s.slug);
                    else setOpen(expanded ? null : s.slug);
                  }}
                  className={`${linkCls(inside || fly === s.slug)} w-full justify-between lg:w-12`}
                  {...tipProps(s.title)}
                >
                  <span className="flex items-center gap-3"><Tile color={secColor(s.slug)} Icon={Icon} /> <span className="lg:sr-only">{s.title}</span></span>
                  <ChevronDown size={16} className={`transition lg:hidden ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded && (
                  <div className="lg:hidden mr-6 mt-1 space-y-1 border-r border-gold-500/25 pr-2">
                    {s.subs.map((sub) => {
                      const href = `/${s.slug}/${sub.slug}`;
                      const SubIcon = subIcon(s.slug, sub.slug);
                      const on = pathname === href || pathname.startsWith(href + "/");
                      return (
                        <Link key={sub.slug} href={href} className={linkCls(on)}>
                          <SubIcon aria-hidden="true" size={17} className="shrink-0" style={on ? undefined : { color: MODULE_COLORS[moduleOfPath(href) ?? SECTION_MODULE[s.slug] ?? "requests"].from }} />
                          {sub.title}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {isAdmin && (
            <div className="pt-3 mt-3 border-t border-white/10 space-y-1 lg:mx-3 lg:px-0 lg:space-y-2">
              <p className="px-3 text-xs text-navy-300 lg:hidden">الإعدادات</p>
              <Item cls={linkCls} tip={tipProps} href="/settings/users" label="المستخدمون والصلاحيات" Icon={Settings} active={pathname === "/settings/users"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/company" label="بيانات المنشأة" Icon={Building2} active={pathname === "/settings/company"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/lists" label="القوائم والمراحل" Icon={ListChecks} active={pathname === "/settings/lists"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/fawzi" label="اسأل فوزي" Icon={Bot} active={pathname === "/settings/fawzi"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/audit" label="سجل التدقيق" Icon={History} active={pathname === "/settings/audit"} />
            </div>
          )}
        </nav>

        <div className="relative h-24 shrink-0 overflow-hidden border-t border-white/10 lg:h-14">
          <Skyline sky={false} className="absolute inset-x-0 bottom-0 h-full w-full opacity-60" />
          <p className="relative pt-3 text-center font-display text-sm font-bold lg:hidden"><span className="slogan-live">{BRAND.slogan}</span></p>
        </div>
      </aside>

      {/* تلميح اسم الخدمة بجانب الشريط */}
      {tip && !fly && (
        <div role="tooltip" className="rail-tip print:hidden hidden lg:block fixed z-50 -translate-y-1/2 pointer-events-none" style={{ top: tip.y, right: 94 }}>
          {tip.label}
        </div>
      )}

      {/* لوحة الصفحات الفرعية للقسم — شبكة أيقونات */}
      {flySection && (
        <>
          <div className="hidden lg:block fixed inset-0 z-30 bg-black/30" onClick={() => setFly(null)} aria-hidden="true" />
          <div
            data-flyout
            role="dialog"
            aria-label={flySection.title}
            className="rail-fly shell-dark shell-side print:hidden hidden lg:flex fixed inset-y-0 z-40 w-[22rem] flex-col"
            style={{ right: 84 }}
            onClick={(e) => (e.target as HTMLElement).closest("a") && setFly(null)}
          >
            <div className="flex items-center gap-3 px-5 h-20 shrink-0">
              <Tile color={secColor(flySection.slug)} Icon={ICONS[flySection.icon]} />
              <h2 className="flex-1 text-lg font-bold text-white">{flySection.title}</h2>
              <button onClick={() => setFly(null)} className="rounded-lg p-1.5 text-navy-200 hover:bg-white/10 hover:text-white" aria-label="إغلاق">
                <X size={18} />
              </button>
            </div>
            <div className="mx-5 h-px bg-gradient-to-l from-transparent via-gold-500/60 to-transparent" />
            <div className="rail-scroll flex-1 overflow-y-auto p-4 grid grid-cols-3 content-start gap-2">
              {flySection.subs.map((sub) => {
                const href = `/${flySection.slug}/${sub.slug}`;
                const SubIcon = subIcon(flySection.slug, sub.slug);
                const c = MODULE_COLORS[moduleOfPath(href) ?? SECTION_MODULE[flySection.slug] ?? "requests"];
                const on = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link key={sub.slug} href={href} aria-current={on ? "page" : undefined}
                    className={`rail-cell group flex flex-col items-center gap-2 rounded-2xl px-1.5 pt-3 pb-2.5 text-center transition ${on ? "is-on" : ""}`}>
                    <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl text-white shadow-md transition group-hover:scale-105"
                      style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}>
                      <SubIcon size={22} />
                    </span>
                    <span className="text-[12px] font-semibold leading-snug text-navy-100 group-hover:text-white">{sub.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}
    </>
  );
}
