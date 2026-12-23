// هيكل الأقسام والأقسام الفرعية — أي قسم جديد يتضاف هنا يظهر في القائمة تلقائياً
import type { Department } from "@prisma/client";

export type SubSection = { slug: string; title: string };
export type Section = {
  slug: string;
  title: string;
  department: Department;
  sharedWith?: Department[]; // أقسام تانية مسموح لها تدخل القسم ده
  icon: "users" | "handshake" | "clipboard" | "folder" | "wallet" | "megaphone" | "clock";
  subs: SubSection[];
};

export const SECTIONS: Section[] = [
  {
    slug: "employees", title: "الموظفين", department: "EMPLOYEES", icon: "users",
    subs: [
      { slug: "management", title: "الإدارة والمناصب القيادية" },
      { slug: "profiles", title: "سجل الموظفين" },
      { slug: "requests", title: "طلبات الموظفين" },
      { slug: "advances", title: "السلف على الراتب" },
      { slug: "discipline", title: "المخالفات والجزاءات" },
      { slug: "org-chart", title: "الهيكل التنظيمي" },
      { slug: "leaves", title: "الإجازات والأذونات" },
      { slug: "goals", title: "الأهداف الشهرية" },
      { slug: "training", title: "التدريب والشهادات" },
      { slug: "signatures", title: "سجل التوقيعات" },
      { slug: "recruitment", title: "التوظيف" },
      { slug: "onboarding", title: "التهيئة وفترة التجربة" },
      { slug: "performance", title: "تقييم الأداء" },
      { slug: "payroll", title: "الرواتب والمستحقات" },
      { slug: "incentives", title: "حوافز الموظفين" },
    ],
  },
  {
    slug: "attendance", title: "الحضور والانصراف", department: "ATTENDANCE", icon: "clock",
    subs: [
      { slug: "today", title: "لوحة اليوم" },
      { slug: "calendar", title: "السجل الشهري" },
      { slug: "shifts", title: "جدول الورديات" },
      { slug: "report", title: "التقارير" },
      { slug: "requests", title: "الطلبات والموافقات" },
      { slug: "import", title: "استيراد جهاز البصمة" },
      { slug: "settings", title: "المواعيد والإعدادات" },
    ],
  },
  {
    slug: "clients", title: "العملاء", department: "CLIENTS", sharedWith: ["REQUESTS"], icon: "handshake",
    subs: [
      { slug: "directory", title: "العملاء" },
      { slug: "companies", title: "الشركات" },
      { slug: "pipeline", title: "مسار المبيعات" },
      { slug: "opportunities", title: "فرص البيع" },
      { slug: "renewals", title: "خطة التجديدات" },
      { slug: "compliance", title: "الامتثال النظامي" },
      { slug: "workers", title: "العمالة والإقامات" },
      { slug: "contracts", title: "العقود والاتفاقيات" },
      { slug: "communications", title: "سجل التواصل والمتابعات" },
      { slug: "calendar", title: "تقويم المتابعات" },
      { slug: "bookings", title: "مواعيد العملاء" },
      { slug: "messages", title: "رسائل العملاء" },
      { slug: "complaints", title: "الشكاوى" },
      { slug: "referrals", title: "برنامج الإحالة" },
      { slug: "alerts", title: "التنبيهات والمواعيد" },
      { slug: "analytics", title: "تحليلات العملاء" },
      { slug: "data-quality", title: "جودة البيانات" },
    ],
  },
  {
    slug: "requests", title: "المعاملات", department: "REQUESTS", sharedWith: ["CLIENTS"], icon: "clipboard",
    subs: [
      { slug: "today", title: "يومي" },
      { slug: "tower", title: "برج المراقبة" },
      { slug: "risk", title: "معاملات في خطر" },
      { slug: "followups", title: "متابعة المنتظرين" },
      { slug: "intake", title: "طلبات العملاء الإلكترونية" },
      { slug: "all", title: "كل المعاملات" },
      { slug: "batches", title: "دفعات المعاملات" },
      { slug: "library", title: "مكتبة الإجراءات" },
      { slug: "sla", title: "اتفاقية مستوى الخدمة" },
      { slug: "tracking", title: "لوحة المتابعة" },
      { slug: "quotes", title: "عروض الأسعار" },
      { slug: "deliverables", title: "تسليم المخرجات" },
      { slug: "calendar", title: "تقويم المواعيد" },
      { slug: "analytics", title: "تحليلات المعاملات" },
      { slug: "workload", title: "ضغط العمل على الفريق" },
      { slug: "quality", title: "بوابة الجودة" },
      { slug: "profitability", title: "تقرير الربحية" },
      { slug: "templates", title: "قوالب المعاملات" },
      { slug: "rules", title: "قواعد الأتمتة" },
      { slug: "auto-assign", title: "التوزيع التلقائي" },
      { slug: "backups", title: "بديل الإجازة" },
      { slug: "recurring", title: "المعاملات الدورية" },
      { slug: "gov-notes", title: "ملاحظات الجهات" },
      { slug: "replies", title: "الردود الجاهزة" },
      { slug: "services", title: "مسارات الخدمات ومددها" },
    ],
  },
  {
    slug: "admin-affairs", title: "الشؤون الإدارية", department: "ADMIN_AFFAIRS", icon: "folder",
    subs: [
      { slug: "correspondence", title: "الصادر والوارد" },
      { slug: "archive", title: "الأرشيف والمستندات" },
      { slug: "assets", title: "الأصول والعُهد" },
      { slug: "fleet", title: "أسطول السيارات" },
      { slug: "licenses", title: "التراخيص والاشتراكات" },
      { slug: "rooms", title: "القاعات" },
      { slug: "supplies", title: "المستلزمات" },
      { slug: "procurement", title: "المشتريات والموردين" },
    ],
  },
  {
    slug: "accounts", title: "الحسابات", department: "ACCOUNTS", icon: "wallet",
    subs: [
      { slug: "invoices", title: "الفواتير" },
      { slug: "payments", title: "المدفوعات والتحصيلات" },
      { slug: "collections", title: "متابعة التحصيل" },
      { slug: "bank", title: "مطابقة كشف البنك" },
      { slug: "proofs", title: "إثباتات التحويل" },
      { slug: "gov-fees", title: "استرداد الرسوم الحكومية" },
      { slug: "cashflow", title: "التدفق النقدي" },
      { slug: "expenses", title: "المصروفات" },
      { slug: "petty-cash", title: "العهد النقدية" },
      { slug: "bills", title: "فواتير الموردين" },
      { slug: "reports", title: "التقارير المالية" },
      { slug: "client-profitability", title: "ربحية العملاء" },
      { slug: "unit-profitability", title: "ربحية الإدارات" },
      { slug: "cost-centers", title: "مراكز التكلفة" },
      { slug: "ledger", title: "القيود والقوائم المالية" },
      { slug: "period-lock", title: "إقفال الفترات" },
    ],
  },
  {
    slug: "pr", title: "العلاقات العامة", department: "PR", icon: "megaphone",
    subs: [
      { slug: "overview", title: "لوحة العلاقات العامة" },
      { slug: "surveys", title: "استبيانات رضا العملاء" },
      { slug: "partnerships", title: "الجهات والشراكات" },
      { slug: "events", title: "الفعاليات والمؤتمرات" },
      { slug: "campaigns", title: "الحملات وتقويم المحتوى" },
      { slug: "media", title: "التغطية الإعلامية" },
    ],
  },
];


export const DEPARTMENT_LABELS: Record<Department, string> = Object.fromEntries(
  SECTIONS.map((s) => [s.department, s.title]),
) as Record<Department, string>;

export function findSection(slug: string) {
  return SECTIONS.find((s) => s.slug === slug);
}
