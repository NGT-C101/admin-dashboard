import Link from "next/link";
import { Bot, Bug, ScanText, Send, Building2, ChevronLeft, DatabaseBackup, HeartPulse, History, ListChecks, Settings, type LucideIcon } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { backupProblems, backupStatus, restoreCheck } from "@/lib/backup-status";
import { baseDb, db } from "@/lib/db";

export const metadata = { title: "الإعدادات" };

type Tile = { href: string; title: string; desc: string; icon: LucideIcon; tone: string; stat?: string };

// الإعدادات كبطاقات بأيقونات بدل القائمة الطويلة — كل بطاقة تفتح صفحتها
export default async function SettingsHub() {
  await requireAdmin();
  const [users, lists, backup] = await Promise.all([
    db.user.count({ where: { active: true } }),
    db.stage.count(),
    backupStatus().catch(() => null),
  ]);
  const openErrors = await baseDb.errorGroup.count({ where: { resolvedAt: null } }).catch(() => 0);
  const backupIssues = backupProblems(backup, await restoreCheck().catch(() => null)).length;
  const groups: { title: string; tiles: Tile[] }[] = [
    { title: "المنشأة والفريق", tiles: [
      { href: "/settings/users", title: "المستخدمون والصلاحيات", desc: "الحسابات، الأدوار، وصلاحية كل قسم", icon: Settings, tone: "#2a5bd7", stat: `${users} مستخدم نشط` },
      { href: "/settings/company", title: "بيانات المنشأة", desc: "الاسم، الشعار، الختم، والبيانات الضريبية", icon: Building2, tone: "#c39646" },
      { href: "/settings/lists", title: "القوائم والمراحل", desc: "مراحل المعاملات والقوائم المستخدمة في النماذج", icon: ListChecks, tone: "#0e9f7e", stat: `${lists} مرحلة` },
    ] },
    { title: "الذكاء الاصطناعي", tiles: [
      { href: "/settings/fawzi", title: "اسأل فوزي", desc: "تشغيل المساعد، الحدود الشهرية، والاستخدام", icon: Bot, tone: "#7c3aed" },
    ] },
    { title: "الأمان والتشغيل", tiles: [
      { href: "/settings/audit", title: "سجل التدقيق", desc: "من عمل ماذا ومتى في المنصة", icon: History, tone: "#475569" },
      { href: "/settings/backups", title: "النسخ الاحتياطي", desc: "النسخ المشفرة واختبار الاسترجاع", icon: DatabaseBackup, tone: "#0284c7", stat: backupIssues ? `${backupIssues} تنبيه` : backup ? "تعمل بشكل سليم" : "لم تُسجَّل نسخة بعد" },
      { href: "/settings/health", title: "حالة المنصة", desc: "السيرفر، قاعدة البيانات، والملفات", icon: HeartPulse, tone: "#e0673f" },
      { href: "/settings/messaging", title: "التواصل مع العملاء", desc: "إيميل وواتساب رسمي ورسائل نصية أوتوماتيكية", icon: Send, tone: "#0e9f7e" },
      { href: "/settings/ocr", title: "قراءة المستندات", desc: "اقرأ رقم الإقامة والسجل من صورة — على السيرفر فقط", icon: ScanText, tone: "#2a5bd7" },
      { href: "/settings/errors", title: "سجل الأخطاء", desc: "أخطاء السيرفر والمتصفح مجمّعة مع التنبيه", icon: Bug, tone: "#b4372a", stat: openErrors ? `${openErrors} خطأ مفتوح` : "لا توجد أخطاء" },
    ] },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="الإعدادات" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإعدادات" }]} subtitle="كل إعدادات المنصة في مكان واحد" />
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          <h2 className="font-semibold">{g.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.tiles.map((t) => (
              <Link key={t.href} href={t.href} className="card set-tile" style={{ "--tone": t.tone } as React.CSSProperties}>
                <span className="set-ic" aria-hidden="true"><t.icon size={22} strokeWidth={1.8} /></span>
                <span className="min-w-0 flex-1">
                  <b className="block">{t.title}</b>
                  <span className="block text-xs text-neutral-500">{t.desc}</span>
                  {t.stat && <span className="set-stat">{t.stat}</span>}
                </span>
                <ChevronLeft size={18} className="set-go" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
