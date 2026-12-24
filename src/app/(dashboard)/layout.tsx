import { dueTaskCount } from "@/lib/task-center";
import { riyadhToday } from "@/lib/time";
import Link from "next/link";
import { ChevronDown, KeyRound } from "lucide-react";
import GlobalSearch from "@/components/GlobalSearch";
import NotificationBell from "@/components/NotificationBell";
import ChatButton from "@/components/chat/ChatButton";
import ThemeToggle from "@/components/nx/ThemeToggle";
import HeaderDate from "@/components/vis/HeaderDate";
import Sidebar from "@/components/Sidebar";
import FawziChat from "@/components/FawziChat";
import MobileTabBar, { type TabItem } from "@/components/MobileTabBar";
import NavProgress from "@/components/NavProgress";
import CountUpAll from "@/components/CountUpAll";
import UiEnhancers from "@/components/UiEnhancers";
import TipLayer from "@/components/TipLayer";
import PeekCards from "@/components/vis/PeekCards";
import ScrollAids from "@/components/vis/ScrollAids";
import TableTools from "@/components/vis/TableTools";
import StatusMorph from "@/components/vis/StatusMorph";
import WhatsNew from "@/components/vis/WhatsNew";
import SectionMark from "@/components/vis/SectionMark";
import Tour from "@/components/vis/Tour";
import ShellSignals from "@/components/vis/ShellSignals";
import ErrorWatch from "@/components/ease/ErrorWatch";
import SwipeRows from "@/components/SwipeRows";
import UndoToast from "@/components/ease/UndoToast";
import PageWatch from "@/components/ease/PageWatch";
import ModuleTint, { BootFlag } from "@/components/ease/ModuleTint";
import RecentTracker from "@/components/ease/RecentTracker";
import LogoutForm from "@/components/ease/LogoutForm";
import KeyboardShortcuts, { type Jump } from "@/components/ease/KeyboardShortcuts";
import MotionToggle from "@/components/MotionToggle";
import InstallApp from "@/components/InstallApp";
import ResponsiveTables from "@/components/ResponsiveTables";
import MobileExtras from "@/components/MobileExtras";
import { Suspense } from "react";
import { fawziOn } from "@/lib/fawzi-settings";
import { can, canAccess, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { unreadWhere, userDepartment } from "@/lib/announcements";
import { approvalCount } from "@/lib/approvals-server";
import { SECTIONS } from "@/lib/nav";
import { inboxWhere, orgScope } from "@/lib/handoffs";
import { initials } from "@/lib/hr";
import { logout } from "../login/actions";
import { headers } from "next/headers";
import { BRAND } from "@/lib/brand";
import { currentOccasion } from "@/lib/occasion";
import { redirect } from "next/navigation";
import { getTwoFactorPolicy, twoFactorRequired } from "@/lib/security";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // صفحة "حسابي" لازم تفضل متاحة لو المستخدم مطلوب منه يغيّر كلمة المرور
  const user = await requireUser({ allowPasswordChange: true });
  // التحقق بخطوتين إلزامي ولم يُفعَّل: كل الصفحات تحوّل إلى «حسابي» لتفعيله
  if (!user.twoFactor && !user.mustChangePassword && twoFactorRequired(await getTwoFactorPolicy(), user.isAdmin)) {
    const path = (await headers()).get("x-pathname") ?? "";
    if (path !== "/account") redirect("/account?setup2fa=1");
  }
  const sections = SECTIONS.filter((s) => canAccess(user, s));
  const dept = await userDepartment(user);
  const hScope = await orgScope(user.employeeId);
  const [employee, approvalsPending, reports, announcementsUnread, handoffsOpen, tasksDue, notifUnread] = await Promise.all([
    user.employeeId ? db.employee.findUnique({ where: { id: user.employeeId }, select: { jobTitle: true } }) : null,
    approvalCount(user),
    user.employeeId ? db.employee.count({ where: { managerId: user.employeeId, status: { not: "TERMINATED" } } }) : 0,
    db.announcement.count({ where: unreadWhere(user, dept) }),
    db.txHandoff.count({ where: { AND: [inboxWhere(user, hScope), { status: "OPEN" }] } }),
    dueTaskCount(user.id, riyadhToday()),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const fawzi = (await fawziOn()) && !user.mustChangePassword;
  const tabs: TabItem[] = [
    { href: "/", label: "الرئيسية", icon: "home" },
    ...(canAccess(user, SECTIONS.find((s) => s.slug === "requests")!) ? [
      { href: "/requests/today", label: "يومي", icon: "today" as const },
      { href: "/requests/all", label: "المعاملات", icon: "tx" as const },
    ] : []),
    // العملاء يظهر فقط لمن لا يرى المعاملات (حتى يبقى الشريط خمسة أزرار)
    ...(!canAccess(user, SECTIONS.find((s) => s.slug === "requests")!) && canAccess(user, SECTIONS.find((s) => s.slug === "clients")!) ? [{ href: "/clients/directory", label: "العملاء", icon: "clients" as const }] : []),
    { href: "/notifications", label: "الإشعارات", icon: "bell", badge: notifUnread },
  ];
  // اختصارات «G ثم حرف» حسب صلاحيات المستخدم
  const canAddTx = can(user, "requests", "EDIT");
  const has = (slug: string) => { const sec = SECTIONS.find((x) => x.slug === slug); return !!sec && canAccess(user, sec); };
  const jumps: Jump[] = [
    { code: "KeyH", key: "H", label: "الرئيسية", href: "/" },
    ...(has("requests") ? [{ code: "KeyT", key: "T", label: "يومي", href: "/requests/today" }, { code: "KeyM", key: "M", label: "المعاملات", href: "/requests/all" }] : []),
    ...(has("clients") ? [{ code: "KeyC", key: "C", label: "العملاء", href: "/clients/directory" }] : []),
    ...(has("employees") ? [{ code: "KeyE", key: "E", label: "الموظفين", href: "/employees/profiles" }] : []),
    ...(has("accounts") ? [{ code: "KeyA", key: "A", label: "الحسابات", href: "/accounts" }] : []),
    { code: "KeyP", key: "P", label: "حسابي", href: "/account" },
  ];
  const teamLead = reports > 0 && !canAccess(user, SECTIONS.find((s) => s.slug === "employees")!);

  return (
    <div className="app-shell min-h-screen print:bg-white" data-uid={user.id} data-occasion={currentOccasion()?.key}>
      {/* شاشة البداية بشعار NGT: مرة واحدة في كل جلسة متصفح (تُخفى بعدها من سكربت الرأس) */}
      <BootFlag />
      <div className="boot-splash" aria-hidden="true">
        <span className="boot-mark">
          <svg className="boot-ring" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" /></svg>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logoOnDark} alt="" className="boot-logo" />
        </span>
        <span className="boot-tag">{BRAND.slogan}</span>
        <span className="boot-bar" />
      </div>
      <Sidebar sections={sections} isAdmin={user.isAdmin} hasEmployee={!!user.employeeId} approvalsPending={approvalsPending} announcementsUnread={announcementsUnread} teamLead={teamLead} handoffsOpen={handoffsOpen} tasksDue={tasksDue} showHandoffs={!!user.employeeId || user.isAdmin} />
      <div className="app-col lg:mr-72 rail:mr-[84px] print:mr-0 transition-[margin]">
        <header className="shell-dark shell-bar print:hidden sticky top-0 z-30 h-[72px] backdrop-blur-md border-b flex items-center gap-2.5 pr-16 pl-3 sm:pl-4 lg:px-8">
          <GlobalSearch />
          <div className="flex-1" />
          <HeaderDate />
          <ThemeToggle />
          <ChatButton />
          <NotificationBell />
          {/* حساب المستخدم: الاسم والمسمى، ومنه «حسابي» و«خروج» */}
          <details className="group relative">
            <summary className="ng-account" aria-label="قائمة الحساب">
              <span className="size-9 rounded-full bg-navy-700 ring-2 ring-gold-500 text-gold-200 text-sm font-bold flex items-center justify-center" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="hidden sm:block text-right leading-tight">
                <span className="block text-sm font-semibold">{user.name}</span>
                <span className="block text-xs text-neutral-500">{user.isAdmin ? "مدير النظام" : employee?.jobTitle ?? "مستخدم"}</span>
              </span>
              <ChevronDown size={16} className="text-neutral-500 transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="ng-menu">
              <Link href="/account"><KeyRound size={16} className="text-gold-300" /> حسابي وكلمة المرور</Link>
              <MotionToggle />
              <LogoutForm action={logout} />
            </div>
          </details>
        </header>
        {/* رأس الطباعة: يظهر فقط عند الطباعة، ويُخفى تلقائياً في المستندات التي لها ترويسة خاصة (فاتورة، خطاب، قسيمة…) */}
        <div className="print-head" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logoOnLight} alt="" />
          <div><b>{BRAND.company}</b><span>{BRAND.slogan}</span></div>
          <span className="print-date" data-print-stamp />
        </div>
        {/* «جديد في المنصة» شريط داخل الصفحة أعلى المحتوى، لا يغطي البيانات */}
        <WhatsNew />
        <main className={`p-4 pb-28 lg:p-8 print:p-0 ${fawzi ? "lg:pb-24" : ""}`}>{children}</main>
        <div className="print-foot" aria-hidden="true">مستخرج من {BRAND.name} · <span data-print-stamp /></div>
      </div>
      <Suspense fallback={null}><NavProgress /></Suspense>
      <CountUpAll />
      <Suspense fallback={null}><UiEnhancers /></Suspense>
      <TipLayer />
      <PeekCards />
      <ScrollAids />
      <TableTools />
      <StatusMorph />
      <Tour />
      <SectionMark />
      <ShellSignals />
      <ErrorWatch />
      <SwipeRows />
      <UndoToast />
      <RecentTracker />
      <PageWatch />
      <ModuleTint />
      <KeyboardShortcuts canAddTx={canAddTx} jumps={jumps} />
      <MobileTabBar items={tabs} />
      <InstallApp />
      <ResponsiveTables />
      <MobileExtras canAddTx={canAddTx} />
      {fawzi && (
        <FawziChat userId={user.id} firstName={user.name.split(" ")[0]} slugs={[...sections.map((s) => s.slug), "account"]} />
      )}
    </div>
  );
}
