"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bot, BookUser, Building2, ChevronDown, ClipboardList, Clock, Fingerprint, FolderOpen, Handshake, Award, Inbox, LayoutDashboard, ListChecks, History, UserCircle,
  Megaphone, Menu, Gavel, Target, Settings, Trophy, Tv, Users, Wallet, X,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import ShineLogo from "@/components/ui/ShineLogo";
import type { Section } from "@/lib/nav";
import Skyline from "@/components/ui/Skyline";
import { MODULE_COLORS, SECTION_MODULE, moduleOfPath } from "@/lib/module-colors";

// أيقونة داخل مربع بلون القسم
function Tile({ color, children }: { color: string; children: React.ReactNode }) {
  return <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg text-white shadow-sm" style={{ background: color }}>{children}</span>;
}

const ICONS = {
  users: Users, handshake: Handshake, clipboard: ClipboardList,
  folder: FolderOpen, wallet: Wallet, megaphone: Megaphone, clock: Clock,
};

export default function Sidebar({ sections, isAdmin, hasEmployee, pendingApprovals = 0, attendancePending = 0, advancesPending = 0, announcementsUnread = 0, teamLead = false }: {
  sections: Section[]; isAdmin: boolean; hasEmployee: boolean; pendingApprovals?: number; attendancePending?: number; advancesPending?: number; announcementsUnread?: number;
  teamLead?: boolean; // مدير مباشر بدون صلاحية على قسم الموظفين
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(pathname.split("/")[1] || null);

  const linkCls = (active: boolean) =>
    `flex items-center gap-3 rounded-xl px-3 min-h-11 text-[15px] transition ${
      active ? "bg-gradient-to-l from-gold-300 via-gold-500 to-gold-600 text-navy-950 font-bold shadow-lg shadow-gold-700/30" : "text-navy-100 hover:bg-white/8 hover:text-white"
    }`;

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
        className={`shell-dark shell-side print:hidden fixed inset-y-0 right-0 z-40 w-64 backdrop-blur border-l border-white/10 flex flex-col transition-transform lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 h-20">
          <Link href="/" className="flex items-center gap-3">
            <ShineLogo src={BRAND.logoOnDark} alt={BRAND.short} width={72} height={40} priority className="h-9" />
            <span className="text-xs leading-tight text-navy-200">{BRAND.tagline}</span>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-neutral-400" aria-label="إغلاق">
            <X size={20} />
          </button>
        </div>

        <div className="mx-4 h-px bg-gradient-to-l from-transparent via-gold-500/60 to-transparent" />

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" onClick={(e) => (e.target as HTMLElement).closest("a") && setMobileOpen(false)}>
          <a href="/office-board" target="_blank" rel="noopener noreferrer" className={linkCls(false)} title="تُفتح في نافذة جديدة — مناسبة لتلفزيون المكتب">
            <Tile color="linear-gradient(135deg,#f0d08a,#b8892f)"><Tv size={15} /></Tile> شاشة المكتب
          </a>
          <Link href="/leaderboard" className={linkCls(pathname.startsWith("/leaderboard"))}>
            <Tile color="linear-gradient(135deg,#f59e0b,#b45309)"><Trophy size={15} /></Tile> لوحة الشرف
          </Link>
          <Link href="/" className={linkCls(pathname === "/")}>
            <LayoutDashboard size={18} /> الرئيسية
          </Link>
          {hasEmployee && (
            <Link href="/me" className={linkCls(pathname === "/me")}>
              <UserCircle size={18} /> خدماتي
            </Link>
          )}
          {hasEmployee && (
            <Link href="/attendance/mine" className={linkCls(pathname === "/attendance/mine")}>
              <Fingerprint size={18} /> حضوري وطلباتي
            </Link>
          )}
          <Link href="/directory" className={linkCls(pathname === "/directory")}>
            <BookUser size={18} /> دليل الموظفين
          </Link>
          <Link href="/announcements" className={linkCls(pathname.startsWith("/announcements"))}>
            <Tile color={MODULE_COLORS.announcements.solid}><Megaphone size={15} /></Tile> الإعلانات
            {announcementsUnread > 0 && <span className="mr-auto rounded-full bg-gold-500 px-2 text-xs font-bold text-navy-950" aria-label={`${announcementsUnread} غير مقروء`}>{announcementsUnread}</span>}
          </Link>
          {teamLead && (
            <Link href="/employees/performance" className={linkCls(pathname.startsWith("/employees/performance"))}>
              <Award size={18} /> تقييم أداء فريقي
            </Link>
          )}
          {teamLead && (
            <Link href="/employees/discipline" className={linkCls(pathname.startsWith("/employees/discipline"))}>
              <Gavel size={18} /> مخالفات فريقي
            </Link>
          )}
          {teamLead && (
            <Link href="/employees/goals" className={linkCls(pathname.startsWith("/employees/goals"))}>
              <Target size={18} /> أهداف فريقي
            </Link>
          )}
          {pendingApprovals > 0 && (
            <Link href="/employees/leaves" className={linkCls(pathname === "/employees/leaves")}>
              <Inbox size={18} /> طلبات بانتظار موافقتي
              <span className="mr-auto rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{pendingApprovals}</span>
            </Link>
          )}

          {advancesPending > 0 && (
            <Link href="/employees/advances?tab=queue" className={linkCls(pathname === "/employees/advances")}>
              <Inbox size={18} /> سلف بانتظار قراري
              <span className="mr-auto rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{advancesPending}</span>
            </Link>
          )}

          {attendancePending > 0 && (
            <Link href="/attendance/requests" className={linkCls(pathname === "/attendance/requests")}>
              <Inbox size={18} /> طلبات حضور بانتظار موافقتي
              <span className="mr-auto rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{attendancePending}</span>
            </Link>
          )}

          {sections.map((s) => {
            const Icon = ICONS[s.icon];
            const expanded = open === s.slug;
            return (
              <div key={s.slug}>
                <button
                  onClick={() => setOpen(expanded ? null : s.slug)}
                  className={`${linkCls(false)} w-full justify-between`}
                >
                  <span className="flex items-center gap-3"><Tile color={MODULE_COLORS[SECTION_MODULE[s.slug] ?? "requests"].solid}><Icon size={15} /></Tile> {s.title}</span>
                  <ChevronDown size={16} className={`transition ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded && (
                  <div className="mr-6 mt-1 space-y-1 border-r border-gold-500/25 pr-2">
                    {s.subs.map((sub) => {
                      const href = `/${s.slug}/${sub.slug}`;
                      return (
                        <Link key={sub.slug} href={href} className={linkCls(pathname === href || pathname.startsWith(href + "/"))}>
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full ring-2 ring-white/20" style={{ background: MODULE_COLORS[moduleOfPath(href) ?? SECTION_MODULE[s.slug] ?? "requests"].solid }} />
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
            <div className="pt-3 mt-3 border-t border-white/10 space-y-1">
              <p className="px-3 text-xs text-navy-300">الإعدادات</p>
              <Link href="/settings/users" className={linkCls(pathname === "/settings/users")}>
                <Settings size={18} /> المستخدمون والصلاحيات
              </Link>
              <Link href="/settings/company" className={linkCls(pathname === "/settings/company")}>
                <Building2 size={18} /> بيانات المنشأة
              </Link>
              <Link href="/settings/lists" className={linkCls(pathname === "/settings/lists")}>
                <ListChecks size={18} /> القوائم والمراحل
              </Link>
              <Link href="/settings/fawzi" className={linkCls(pathname === "/settings/fawzi")}>
                <Bot size={18} /> اسأل فوزي
              </Link>
              <Link href="/settings/audit" className={linkCls(pathname === "/settings/audit")}>
                <History size={18} /> سجل التدقيق
              </Link>
            </div>
          )}
        </nav>

        <div className="relative h-24 shrink-0 overflow-hidden border-t border-white/10">
          <Skyline sky={false} className="absolute inset-x-0 bottom-0 h-full w-full opacity-60" />
          <p className="relative pt-3 text-center font-display text-sm font-bold"><span className="slogan-live">{BRAND.slogan}</span></p>
        </div>
      </aside>
    </>
  );
}
