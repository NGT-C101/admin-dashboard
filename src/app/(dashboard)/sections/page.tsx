import Link from "next/link";
import {
  Building2, ChevronLeft, ClipboardList, Clock, Crown, FileText, Fingerprint, FolderOpen, Handshake, IdCard, Layers,
  LineChart, Mails, Megaphone, PartyPopper, Settings, Users, Wallet, type LucideIcon,
} from "lucide-react";
import GoldSkyline from "@/components/sections/GoldSkyline";
import SectionArt, { type ArtKind } from "@/components/sections/SectionArt";
import { canAccess, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeExecutive, monthKeyOf, monthLabel } from "@/lib/executive";
import { OPEN_TX } from "@/lib/client-ops";
import { SECTIONS } from "@/lib/nav";
import { riyadhToday } from "@/lib/time";

export const dynamic = "force-dynamic";

// «أقسام المنصة»: كل أقسام المنصة في بطاقات لؤلؤية برسومات ذهبية (مرجع التصميم المعتمد من المالك)
// تظهر للمستخدم الأقسام المسموح له بها فقط، والأرقام تُحسب لتلك الأقسام فقط

type Stat = { icon: LucideIcon; label: string; href: string; value?: string; unit?: string; pill?: string; progress?: number };
type Card = { kind: ArtKind; title: string; desc: string; icon: LucideIcon; href: string; stat?: Stat; bubble?: string };

const num = new Intl.NumberFormat("en-US");
const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const DESC: Record<string, string> = {
  clients: "إدارة بيانات العملاء وملفات الشركات",
  requests: "متابعة المعاملات وإجراءات إنجازها",
  accounts: "إدارة التحصيل والفواتير والمدفوعات",
  employees: "ملفات الموظفين والرواتب والإجازات والأداء",
  attendance: "الحضور اليومي والسجل الشهري والطلبات",
  "admin-affairs": "الصادر والوارد والأرشيف والأصول والمشتريات",
  pr: "الاستبيانات والشراكات والفعاليات والحملات",
};
const ICON: Record<string, LucideIcon> = {
  clients: Users, requests: Layers, accounts: Wallet, employees: IdCard, attendance: Clock, "admin-affairs": FolderOpen, pr: Megaphone,
};
// ترتيب البطاقات كما في المرجع: العملاء ثم المعاملات ثم الحسابات
const ORDER = ["clients", "requests", "accounts", "employees", "attendance", "admin-affairs", "pr"];

export default async function SectionsPage() {
  const user = await requireUser();
  const allowed = new Set(SECTIONS.filter((s) => canAccess(user, s)).map((s) => s.slug));
  const has = (slug: string) => allowed.has(slug);
  const today = riyadhToday();
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));

  const [companies, openTx, inv, staff, present, letters, events, exec, users] = await Promise.all([
    has("clients") ? db.company.count({ where: { status: "ACTIVE" } }) : 0,
    has("requests") ? db.transaction.count({ where: OPEN_TX }) : 0,
    has("accounts")
      ? db.invoice.aggregate({
          where: { kind: "INVOICE", status: "ISSUED", issueDate: { gte: yearStart } },
          _sum: { total: true, paid: true, credited: true, debited: true },
        })
      : null,
    has("employees") || has("attendance") ? db.employee.count({ where: { status: { in: ["ACTIVE", "ON_LEAVE"] } } }) : 0,
    has("attendance") ? db.attendance.count({ where: { date: today, checkIn: { not: null } } }) : 0,
    has("admin-affairs") ? db.letter.count({ where: { status: { in: ["IN_REVIEW", "REVIEWED"] } } }) : 0,
    has("pr") ? db.prEvent.count({ where: { status: "PLANNED", startAt: { gte: today } } }) : 0,
    canSeeExecutive(user),
    user.isAdmin ? db.user.count({ where: { active: true } }) : 0,
  ]);

  const billed = inv ? Number(inv._sum.total ?? 0) + Number(inv._sum.debited ?? 0) - Number(inv._sum.credited ?? 0) : 0;
  const collected = inv ? Number(inv._sum.paid ?? 0) : 0;
  const rate = billed > 0 ? Math.min(100, Math.round((collected / billed) * 100)) : 0;

  const stats: Record<string, Stat> = {
    clients: { icon: Building2, label: "ملفات الشركات", href: "/clients/companies", value: num.format(companies), unit: "منشأة", pill: "نشط" },
    accounts: { icon: Wallet, label: "وضع التحصيل", href: "/accounts/collections", value: amount.format(collected), unit: "ر.س", progress: rate },
    employees: { icon: IdCard, label: "على رأس العمل", href: "/employees/profiles", value: num.format(staff), unit: "موظف" },
    attendance: { icon: Fingerprint, label: "حضور اليوم", href: "/attendance/today", value: `${num.format(present)} من ${num.format(staff)}`, progress: staff ? Math.round((present / staff) * 100) : 0 },
    "admin-affairs": { icon: Mails, label: "مراسلات بانتظار الاعتماد", href: "/admin-affairs/correspondence", value: num.format(letters), unit: "مراسلة" },
    pr: { icon: PartyPopper, label: "فعاليات قادمة", href: "/pr/events", value: num.format(events), unit: "فعالية" },
  };

  const cards: Card[] = ORDER.filter(has).map((slug) => {
    const s = SECTIONS.find((x) => x.slug === slug)!;
    return {
      kind: slug as ArtKind, title: s.title, desc: DESC[slug], icon: ICON[slug], href: `/${slug}/${s.subs[0].slug}`,
      stat: stats[slug], bubble: slug === "requests" ? `${num.format(openTx)} قيد التنفيذ` : undefined,
    };
  });
  if (exec) cards.push({
    kind: "executive", title: "الإدارة التنفيذية", desc: "مؤشرات الأداء المالية والتشغيلية في لوحة واحدة", icon: Crown, href: "/executive",
    stat: { icon: LineChart, label: "تقرير الشهر", href: "/executive", value: monthLabel(monthKeyOf(today)) },
  });
  if (user.isAdmin) cards.push({
    kind: "settings", title: "إعدادات المنصة", desc: "المستخدمون والصلاحيات وبيانات المنشأة والقوائم", icon: Settings, href: "/settings/users",
    stat: { icon: Users, label: "المستخدمون النشطون", href: "/settings/users", value: num.format(users), unit: "مستخدم" },
  });

  // روابط سريعة أسفل الصفحة (كما في المرجع)
  const quick = [
    has("clients") && { href: "/clients/directory", label: "سجل العملاء", icon: Handshake },
    has("requests") && { href: "/requests/tracking", label: "متابعة المعاملات", icon: ClipboardList },
    has("accounts") && { href: "/accounts/invoices", label: "الفواتير", icon: FileText },
  ].filter(Boolean) as { href: string; label: string; icon: LucideIcon }[];

  return (
    <div className="ngs space-y-7">
      <header className="ngs-head keep-dark">
        <div className="relative z-10">
          <h1 className="ngs-title">أقسام المنصة</h1>
          <span className="ngs-rule" aria-hidden="true" />
        </div>
        <GoldSkyline className="ngs-sky" />
      </header>

      {cards.length === 0 ? (
        <p className="ng-empty">لا توجد أقسام متاحة لحسابك بعد. تواصل مع مدير النظام لمنحك الصلاحيات.</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <article key={c.kind} className={`ngs-card ${c.stat ? "" : "is-tall"}`}>
              <Link href={c.href} className="ngs-link" aria-label={`فتح قسم ${c.title}`} />
              <div className="ngs-card-top">
                <h2 className="ngs-card-title">
                  <c.icon aria-hidden="true" className="ngs-card-ic" strokeWidth={1.6} />
                  {c.title}
                </h2>
                <p className="ngs-card-desc">{c.desc}</p>
              </div>
              <div className="ngs-art-wrap">
                <SectionArt kind={c.kind} bubble={c.bubble} />
              </div>
              {c.stat && (
                <Link href={c.stat.href} className="ngs-stat">
                  <span className="ngs-stat-main">
                    <span className="ngs-stat-label">
                      <c.stat.icon aria-hidden="true" size={20} strokeWidth={1.6} className="ngs-stat-ic" />
                      {c.stat.label}
                    </span>
                    {c.stat.pill ? (
                      <span className="flex items-center gap-2">
                        <span className="ngs-pill"><span className="ngs-dot" aria-hidden="true" /> {c.stat.pill}</span>
                        <span className="ngs-stat-sub">{c.stat.value} {c.stat.unit}</span>
                      </span>
                    ) : (
                      <span className="ngs-stat-value">
                        {c.stat.value} {c.stat.unit && <small>{c.stat.unit}</small>}
                      </span>
                    )}
                    {c.stat.progress !== undefined && (
                      <span className="ngs-bar-row">
                        <span className="ngs-bar" role="progressbar" aria-valuenow={c.stat.progress} aria-valuemin={0} aria-valuemax={100} aria-label={c.stat.label}>
                          <span style={{ width: `${c.stat.progress}%` }} />
                        </span>
                        <span className="ngs-pct">{c.stat.progress}%</span>
                      </span>
                    )}
                  </span>
                  <span className="ngs-chev" aria-hidden="true"><ChevronLeft size={18} /></span>
                </Link>
              )}
            </article>
          ))}
        </div>
      )}

      {quick.length > 0 && (
        <nav className="ngs-quick keep-dark" aria-label="روابط سريعة">
          {quick.map((q) => (
            <Link key={q.href} href={q.href}>
              <q.icon aria-hidden="true" size={30} strokeWidth={1.5} className="ngs-quick-ic" />
              {q.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
