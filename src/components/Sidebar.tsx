"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bot, BookUser, Building2, DatabaseBackup, ChevronDown, ClipboardList, Clock, Fingerprint, FolderOpen, Handshake, Award, Inbox, LayoutDashboard, ListChecks, ListTodo, History, UserCircle,
  Layers, Megaphone, Menu, Network, Gavel, Target, Settings, Trophy, Tv, Users, Wallet, X, Stamp, BookOpen,
  HeartPulse, Bug, Send, type LucideIcon,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import ShineLogo from "@/components/ui/ShineLogo";
import type { Section } from "@/lib/nav";
import Skyline from "@/components/ui/Skyline";
import { MODULE_COLORS, SECTION_MODULE } from "@/lib/module-colors";
import { subIcon } from "@/lib/nav-icons";

// على الشاشات الكبيرة: شريط أيقونات (افتراضي — قرار المالك) أو قائمة بالعناوين بزر ☰ (يُحفظ على الجهاز). على الجوال: درج كامل بالعناوين
const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
const isRail = () => isDesktop() && document.documentElement.dataset.rail === "1";

// أيقونة خطية ذهبية (مرجع التصميم) — اللون محفوظ في المعامل لتوافق الاستدعاءات
function Tile({ Icon }: { color?: string; Icon: LucideIcon }) {
  return <Icon aria-hidden="true" className="ng-nav-ic size-[21px]" strokeWidth={1.8} />;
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
      <span className="rail:sr-only">{label}</span>
      {count > 0 && (
        <span
          className={`mr-auto rounded-full px-2 text-xs font-bold rail:absolute rail:-left-1 rail:-top-1 rail:mr-0 rail:min-w-5 rail:px-1.5 rail:text-center rail:text-[10px] rail:leading-5 rail:ring-2 rail:ring-navy-950 ${gold ? "bg-gold-500 text-navy-950" : "bg-brand-600 text-white"}`}
          aria-label={countLabel}
        >
          {count}
        </span>
      )}
    </Link>
  );
}

type Tip = { label: string; y: number } | null;

export default function Sidebar({ sections, isAdmin, hasEmployee, approvalsPending = 0, announcementsUnread = 0, teamLead = false, handoffsOpen = 0, tasksDue = 0, showHandoffs = false }: {
  sections: Section[]; isAdmin: boolean; hasEmployee: boolean; approvalsPending?: number; announcementsUnread?: number;
  handoffsOpen?: number; tasksDue?: number; showHandoffs?: boolean;
  teamLead?: boolean; // مدير مباشر بدون صلاحية على قسم الموظفين
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(pathname.split("/")[1] || null); // القسم المفتوح في درج الجوال
  const [fly, setFly] = useState<string | null>(null); // القسم المفتوح في اللوحة المنبثقة (الشاشات الكبيرة)
  const [tip, setTip] = useState<Tip>(null);

  // زر «القائمة» في شريط الجوال السفلي يفتح الدرج
  useEffect(() => {
    const open = () => setMobileOpen(true);
    window.addEventListener("ngt:open-menu", open);
    return () => window.removeEventListener("ngt:open-menu", open);
  }, []);

  useEffect(() => {
    if (!fly) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFly(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fly]);

  const linkCls = (active: boolean) => `ng-nav ${active ? "is-on" : ""}`;

  // تصغير القائمة لشريط أيقونات أو إظهار العناوين (الشاشات الكبيرة) — يُحفظ على الجهاز
  function toggleRail() {
    const on = document.documentElement.dataset.rail !== "1";
    if (on) document.documentElement.dataset.rail = "1";
    else delete document.documentElement.dataset.rail;
    try { localStorage.setItem("ngt-rail", on ? "1" : "0"); } catch {}
    setFly(null);
    setTip(null);
  }

  // تلميح باسم الخدمة عند المرور أو التركيز على الأيقونة
  const tipProps = (label: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onFocus: (e: React.FocusEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onMouseLeave: () => setTip(null),
    onBlur: () => setTip(null),
  });
  function showTip(el: HTMLElement, label: string) {
    if (!isRail()) return;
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
        className={`shell-dark shell-side print:hidden fixed inset-y-0 right-0 z-40 w-72 rail:w-[84px] flex flex-col transition-[transform,width] lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2 px-4 h-[72px] shrink-0 rail:flex-col rail:justify-center rail:gap-1 rail:px-1 rail:h-24">
          <button onClick={toggleRail} className="hidden lg:grid size-10 shrink-0 place-items-center rounded-xl text-navy-100 hover:bg-white/10 hover:text-white" aria-label="تصغير القائمة أو توسيعها">
            <Menu size={22} />
          </button>
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 rail:flex-none" aria-label="الرئيسية">
            <ShineLogo src={BRAND.logoOnDark} alt={BRAND.short} width={72} height={40} priority className="h-9 rail:h-7" />
            <span className="text-[11px] leading-tight text-navy-200 rail:hidden">{BRAND.tagline}</span>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-neutral-400" aria-label="إغلاق">
            <X size={20} />
          </button>
        </div>

        <div className="mx-4 h-px bg-gradient-to-l from-transparent via-gold-500/50 to-transparent rail:mx-3" />

        <nav
          aria-label="القائمة الرئيسية"
          className="rail-scroll flex-1 overflow-y-auto px-3 py-4 space-y-1 rail:px-0 rail:py-3 rail:space-y-2"
          onScroll={() => setTip(null)}
          onClick={(e) => (e.target as HTMLElement).closest("a") && setMobileOpen(false)}
        >
          {/* الترتيب بقرار المالك: شاشة المكتب ← الرئيسية ← أقسام المنصة */}
          <a href="/office-board" target="_blank" rel="noopener noreferrer" className={linkCls(false)} {...tipProps("شاشة المكتب — تُفتح في نافذة جديدة")}>
            <Tile color={GOLD} Icon={Tv} /> <span className="rail:sr-only">شاشة المكتب</span>
          </a>
          <Item cls={linkCls} tip={tipProps} href="/" label="الرئيسية" Icon={LayoutDashboard} active={pathname === "/"} />
          <Item cls={linkCls} tip={tipProps} href="/sections" label="أقسام المنصة" Icon={Layers} active={pathname === "/sections"} />
          <Item cls={linkCls} tip={tipProps} href="/org" label="الأقسام الإدارية" Icon={Network} active={pathname === "/org" || pathname.startsWith("/org/")} />
          <Item cls={linkCls} tip={tipProps} href="/leaderboard" label="لوحة الشرف" Icon={Trophy} color={AMBER} active={pathname.startsWith("/leaderboard")} />
          <Item cls={linkCls} tip={tipProps} href="/tasks" label="مهامي" Icon={ListTodo} active={pathname === "/tasks" || pathname.startsWith("/tasks/")} count={tasksDue} countLabel={`${tasksDue} مهمة مستحقة أو متأخرة`} />
          <Item cls={linkCls} tip={tipProps} href="/approvals" label="بانتظار قراري" Icon={Stamp} color={approvalsPending ? ALERT : undefined} active={pathname === "/approvals"} count={approvalsPending} countLabel={`بانتظار قرارك: ${approvalsPending}`} />
          {hasEmployee && <Item cls={linkCls} tip={tipProps} href="/me" label="خدماتي" Icon={UserCircle} active={pathname === "/me"} />}
          {hasEmployee && <Item cls={linkCls} tip={tipProps} href="/attendance/mine" label="حضوري وطلباتي" Icon={Fingerprint} active={pathname === "/attendance/mine"} />}
          {showHandoffs && <Item cls={linkCls} tip={tipProps} href="/handoffs" label="وارد الإدارات" Icon={Inbox} active={pathname.startsWith("/handoffs")} count={handoffsOpen} countLabel={`${handoffsOpen} بانتظار إدارتك`} />}
          <Item cls={linkCls} tip={tipProps} href="/kb" label="قاعدة المعرفة" Icon={BookOpen} active={pathname === "/kb" || pathname.startsWith("/kb/")} />
          <Item cls={linkCls} tip={tipProps} href="/directory" label="دليل الموظفين" Icon={BookUser} active={pathname === "/directory"} />
          <Item cls={linkCls} tip={tipProps} href="/announcements" label="الإعلانات" Icon={Megaphone} color={MODULE_COLORS.announcements.solid} active={pathname.startsWith("/announcements")}
            count={announcementsUnread} countLabel={`${announcementsUnread} غير مقروء`} gold />
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/performance" label="تقييم أداء فريقي" Icon={Award} active={pathname.startsWith("/employees/performance")} />}
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/discipline" label="مخالفات فريقي" Icon={Gavel} active={pathname.startsWith("/employees/discipline")} />}
          {teamLead && <Item cls={linkCls} tip={tipProps} href="/employees/goals" label="أهداف فريقي" Icon={Target} active={pathname.startsWith("/employees/goals")} />}

          <div className="mx-3 my-3 h-px bg-white/10" aria-hidden="true" />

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
                    if (isRail()) setFly(fly === s.slug ? null : s.slug);
                    else setOpen(expanded ? null : s.slug);
                  }}
                  className={`ng-nav ${fly === s.slug ? "is-on" : inside ? "is-in" : ""} w-full justify-between`}
                  {...tipProps(s.title)}
                >
                  <span className="flex items-center gap-[0.8rem]"><Tile color={secColor(s.slug)} Icon={Icon} /> <span className="rail:sr-only">{s.title}</span></span>
                  <ChevronDown size={16} className={`transition rail:hidden ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded && (
                  <div className="rail:hidden mr-5 mt-1 mb-2 space-y-0.5 border-r border-gold-500/25 pr-2">
                    {s.subs.map((sub) => {
                      const href = `/${s.slug}/${sub.slug}`;
                      const SubIcon = subIcon(s.slug, sub.slug);
                      const on = pathname === href || pathname.startsWith(href + "/");
                      return (
                        <Link key={sub.slug} href={href} className={`${linkCls(on)} ng-sub`} aria-current={on ? "page" : undefined}>
                          <SubIcon aria-hidden="true" size={17} className="ng-nav-ic shrink-0" strokeWidth={1.8} />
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
            <div className="pt-3 mt-3 border-t border-white/10 space-y-1 rail:mx-3 rail:px-0 rail:space-y-2">
              <Link href="/settings" className="block px-3 pb-1 text-xs font-semibold text-navy-300 hover:text-gold-300 rail:hidden">الإعدادات</Link>
              <Item cls={linkCls} tip={tipProps} href="/settings/users" label="المستخدمون والصلاحيات" Icon={Settings} active={pathname === "/settings/users"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/company" label="بيانات المنشأة" Icon={Building2} active={pathname === "/settings/company"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/lists" label="القوائم والمراحل" Icon={ListChecks} active={pathname === "/settings/lists"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/fawzi" label="اسأل فوزي" Icon={Bot} active={pathname === "/settings/fawzi"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/audit" label="سجل التدقيق" Icon={History} active={pathname === "/settings/audit"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/backups" label="النسخ الاحتياطي" Icon={DatabaseBackup} active={pathname === "/settings/backups"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/health" label="حالة المنصة" Icon={HeartPulse} active={pathname === "/settings/health"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/messaging" label="التواصل مع العملاء" Icon={Send} active={pathname === "/settings/messaging"} />
              <Item cls={linkCls} tip={tipProps} href="/settings/errors" label="سجل الأخطاء" Icon={Bug} active={pathname === "/settings/errors"} />
            </div>
          )}
        </nav>

        <div className="relative h-28 shrink-0 overflow-hidden rail:h-16">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.skyline} alt="" aria-hidden="true" className="ng-skyline absolute inset-0 size-full object-cover object-bottom opacity-80 rail:hidden" />
          <Skyline sky={false} className="absolute inset-x-0 bottom-0 hidden h-full w-full opacity-60 rail:block" />
          <p className="relative pt-3 text-center text-sm font-bold rail:hidden"><span className="slogan-live">{BRAND.slogan}</span></p>
        </div>
      </aside>

      {/* تلميح اسم الخدمة بجانب الشريط */}
      {tip && !fly && (
        <div role="tooltip" className="rail-tip print:hidden hidden rail:block fixed z-50 -translate-y-1/2 pointer-events-none" style={{ top: tip.y, right: 94 }}>
          {tip.label}
        </div>
      )}

      {/* لوحة الصفحات الفرعية للقسم — شبكة أيقونات */}
      {flySection && (
        <>
          <div className="hidden rail:block fixed inset-0 z-30 bg-black/30" onClick={() => setFly(null)} aria-hidden="true" />
          <div
            data-flyout
            role="dialog"
            aria-label={flySection.title}
            className="rail-fly shell-dark shell-side print:hidden hidden rail:flex fixed inset-y-0 z-40 w-[22rem] flex-col"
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
                const on = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link key={sub.slug} href={href} aria-current={on ? "page" : undefined}
                    className={`rail-cell group flex flex-col items-center gap-2 rounded-2xl px-1.5 pt-3 pb-2.5 text-center transition ${on ? "is-on" : ""}`}>
                    <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl border border-gold-400/40 bg-gradient-to-b from-navy-700 to-navy-900 text-gold-300 shadow-md transition group-hover:scale-105 group-hover:border-gold-300">
                      <SubIcon size={22} strokeWidth={1.8} />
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
