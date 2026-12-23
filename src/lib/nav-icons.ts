// أيقونة لكل صفحة فرعية في القائمة الجانبية (القائمة المصغّرة بالأيقونات)
// المفتاح: "القسم/الصفحة" كما في lib/nav — أي صفحة بلا أيقونة هنا تأخذ أيقونة افتراضية
import { GanttChart,
  CalendarCheck2,
  Activity, Archive, ArrowLeftRight, Award, BriefcaseBusiness, BadgeCheck, Banknote, BellRing, BookOpen, Boxes, Building2,
  CalendarCheck, CalendarClock, CarFront, CalendarDays, CalendarRange, ChartColumn, ChartLine, ChartPie, Circle,
  ClipboardCheck, ClipboardPen, Coins, Contact, CreditCard, Crown, DatabaseZap, FileChartColumn, FileCheck,
  FileSignature, Fingerprint, Funnel, Gavel, Gift, Globe, GraduationCap, HandCoins, HardHat, Hourglass, IdCard,
  Kanban, Landmark, Layers, Lock, LibraryBig, LayoutDashboard, LayoutTemplate, Lightbulb, Link2, ListChecks, ListTodo, Mail, Mails, MessageSquareReply,
  MessageSquareWarning, MessagesSquare, Network, Newspaper, NotebookPen, PackageCheck, PartyPopper, PiggyBank, Plane,
  RadioTower, Receipt, ReceiptText, ScrollText, Stamp, DoorOpen, PackageOpen, RefreshCw, Repeat, Rocket, Route, Settings2, ShieldAlert, ShieldCheck,
  ShoppingCart, Shuffle, Signature, SmilePlus, Sun, Target, TrendingDown, TrendingUp, Undo2, Wallet, Workflow,
  type LucideIcon,
} from "lucide-react";

const SUB_ICONS: Record<string, LucideIcon> = {
  // الموظفين
  "employees/management": Crown, "employees/profiles": IdCard, "employees/requests": ClipboardPen,
  "employees/advances": HandCoins, "employees/discipline": Gavel, "employees/org-chart": Network,
  "employees/leaves": Plane, "employees/goals": Target, "employees/training": GraduationCap,
  "employees/signatures": Signature, "employees/recruitment": BriefcaseBusiness, "employees/onboarding": ListChecks, "employees/performance": Award, "employees/payroll": Banknote,
  "employees/incentives": Gift,
  // الحضور والانصراف
  "attendance/today": CalendarCheck, "attendance/shifts": CalendarClock, "attendance/calendar": CalendarDays, "attendance/report": FileChartColumn,
  "attendance/requests": ClipboardCheck, "attendance/import": Fingerprint, "attendance/settings": Settings2,
  // العملاء
  "clients/directory": Contact, "clients/companies": Building2, "clients/pipeline": Funnel,
  "clients/opportunities": Lightbulb, "clients/renewals": RefreshCw, "clients/compliance": ShieldCheck,
  "clients/workers": HardHat, "clients/contracts": FileSignature, "clients/communications": MessagesSquare,
  "clients/calendar": CalendarClock, "clients/bookings": CalendarCheck2, "clients/messages": Mail, "clients/complaints": MessageSquareWarning, "clients/referrals": Gift,
  "clients/alerts": BellRing, "clients/analytics": ChartPie, "clients/data-quality": DatabaseZap,
  // المعاملات
  "requests/today": Sun, "requests/tower": RadioTower, "requests/risk": ShieldAlert,
  "requests/followups": Hourglass, "requests/intake": Globe, "requests/all": ListTodo, "requests/batches": Layers, "requests/library": LibraryBig, "requests/sla": Crown,
  "requests/tracking": Kanban, "requests/quotes": Receipt, "requests/deliverables": PackageCheck,
  "requests/calendar": CalendarRange, "requests/analytics": ChartLine, "requests/workload": GanttChart, "requests/quality": BadgeCheck,
  "requests/profitability": TrendingUp, "requests/templates": LayoutTemplate, "requests/rules": Workflow,
  "requests/auto-assign": Shuffle, "requests/backups": ArrowLeftRight, "requests/recurring": Repeat,
  "requests/gov-notes": NotebookPen, "requests/replies": MessageSquareReply, "requests/services": Route,
  // الشؤون الإدارية
  "admin-affairs/correspondence": Mails, "admin-affairs/archive": Archive, "admin-affairs/assets": Boxes, "admin-affairs/fleet": CarFront, "admin-affairs/licenses": Stamp, "admin-affairs/rooms": DoorOpen, "admin-affairs/supplies": PackageOpen,
  "admin-affairs/procurement": ShoppingCart,
  // الحسابات
  "accounts/invoices": ReceiptText, "accounts/payments": CreditCard, "accounts/collections": Coins,
  "accounts/bank": Landmark, "accounts/proofs": FileCheck, "accounts/gov-fees": Undo2,
  "accounts/cashflow": Activity, "accounts/expenses": TrendingDown, "accounts/reports": ChartColumn, "accounts/client-profitability": PiggyBank, "accounts/unit-profitability": Network,
  "accounts/ledger": BookOpen, "accounts/period-lock": Lock, "accounts/petty-cash": Wallet, "accounts/bills": ScrollText, "accounts/cost-centers": ChartPie,
  // العلاقات العامة
  "pr/overview": LayoutDashboard, "pr/surveys": SmilePlus, "pr/partnerships": Link2,
  "pr/events": PartyPopper, "pr/campaigns": Rocket, "pr/media": Newspaper,
};

export function subIcon(section: string, sub: string): LucideIcon {
  return SUB_ICONS[`${section}/${sub}`] ?? Circle;
}
// أيقونة الصفحة الفرعية إن وُجدت (لرأس الصفحة)
export function subIconOrNull(section: string, sub: string): LucideIcon | null {
  return SUB_ICONS[`${section}/${sub}`] ?? null;
}
