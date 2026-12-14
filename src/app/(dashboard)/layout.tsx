import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import GlobalSearch from "@/components/GlobalSearch";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggle from "@/components/nx/ThemeToggle";
import Sidebar from "@/components/Sidebar";
import FawziChat from "@/components/FawziChat";
import { fawziOn } from "@/lib/fawzi-settings";
import { canAccess, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { advanceQueueWhere } from "@/lib/advances";
import { unreadWhere, userDepartment } from "@/lib/announcements";
import { pendingForWhere } from "@/lib/leave";
import { pendingAttCount } from "@/lib/attendance-requests";
import { SECTIONS } from "@/lib/nav";
import { initials } from "@/lib/hr";
import { logout } from "../login/actions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // صفحة "حسابي" لازم تفضل متاحة لو المستخدم مطلوب منه يغيّر كلمة المرور
  const user = await requireUser({ allowPasswordChange: true });
  const sections = SECTIONS.filter((s) => canAccess(user, s));
  const dept = await userDepartment(user);
  const [employee, pendingApprovals, reports, attendancePending, advancesPending, announcementsUnread] = await Promise.all([
    user.employeeId ? db.employee.findUnique({ where: { id: user.employeeId }, select: { jobTitle: true } }) : null,
    db.leaveRequest.count({ where: pendingForWhere(user) }),
    user.employeeId ? db.employee.count({ where: { managerId: user.employeeId, status: { not: "TERMINATED" } } }) : 0,
    pendingAttCount(user),
    db.salaryAdvance.count({ where: advanceQueueWhere(user) }),
    db.announcement.count({ where: unreadWhere(user, dept) }),
  ]);
  const fawzi = (await fawziOn()) && !user.mustChangePassword;
  const teamLead = reports > 0 && !canAccess(user, SECTIONS.find((s) => s.slug === "employees")!);

  return (
    <div className="app-shell min-h-screen print:bg-white">
      <Sidebar sections={sections} isAdmin={user.isAdmin} hasEmployee={!!user.employeeId} pendingApprovals={pendingApprovals} attendancePending={attendancePending} advancesPending={advancesPending} announcementsUnread={announcementsUnread} teamLead={teamLead} />
      <div className="lg:mr-[84px] print:mr-0">
        <header className="shell-dark shell-bar print:hidden relative z-30 h-16 backdrop-blur border-b flex items-center gap-2 pr-16 pl-4 lg:px-8">
          <GlobalSearch />
          <div className="flex-1" />
          <ThemeToggle />
          <NotificationBell />
          <div className="flex items-center gap-2.5 ml-2">
            <span className="size-10 rounded-full bg-navy-700 ring-2 ring-gold-500 text-gold-200 text-sm font-bold flex items-center justify-center" aria-hidden="true">
              {initials(user.name)}
            </span>
            <div className="hidden sm:block">
              <div className="text-sm font-semibold">{user.name}</div>
              <div className="text-xs text-neutral-500">{user.isAdmin ? "مدير النظام" : employee?.jobTitle ?? "مستخدم"}</div>
            </div>
          </div>
          <Link href="/account" aria-label="حسابي" className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100">
            <KeyRound size={16} /> <span className="hidden sm:inline">حسابي</span>
          </Link>
          <form action={logout}>
            <button aria-label="خروج" className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100">
              <LogOut size={16} /> <span className="hidden sm:inline">خروج</span>
            </button>
          </form>
        </header>
        <main className={`p-4 lg:p-8 print:p-0 ${fawzi ? "pb-24 lg:pb-24" : ""}`}>{children}</main>
      </div>
      {fawzi && (
        <FawziChat userId={user.id} firstName={user.name.split(" ")[0]} slugs={[...sections.map((s) => s.slug), "account"]} />
      )}
    </div>
  );
}
