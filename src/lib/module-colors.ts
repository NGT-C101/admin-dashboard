// لون مميز لكل قسم في المنصة (قرار المالك 2026-11-30 من استبيان الألوان)
// يُستخدم في: أيقونات القائمة الجانبية، الخط تحت عنوان الصفحة، مربعات الأيقونات في البطاقات والإشعارات، مربعات الرئيسية، والرسوم البيانية.
// ملف عادي (بدون server-only) لأنه يُستخدم في مكونات العميل أيضاً.

export type ModuleKey =
  | "requests" | "quotes" | "deliverables" | "clients" | "contracts" | "employees" | "attendance" | "leaves"
  | "payroll" | "letters" | "archive" | "assets" | "procurement" | "announcements" | "accounts" | "pr";

// solid: لون الأيقونة والخط — soft: خلفية فاتحة — text: نص على خلفية فاتحة — from/to: تدرج المربعات
export const MODULE_COLORS: Record<ModuleKey, { name: string; solid: string; soft: string; text: string; from: string; to: string }> = {
  requests:      { name: "المعاملات",            solid: "#2563eb", soft: "#eff6ff", text: "#1d4ed8", from: "#60a5fa", to: "#1d4ed8" },
  quotes:        { name: "عروض الأسعار",         solid: "#4f46e5", soft: "#eef2ff", text: "#4338ca", from: "#818cf8", to: "#4338ca" },
  deliverables:  { name: "تسليم المخرجات",       solid: "#0d9488", soft: "#f0fdfa", text: "#0f766e", from: "#2dd4bf", to: "#0f766e" },
  clients:       { name: "العملاء والشركات",     solid: "#059669", soft: "#ecfdf5", text: "#047857", from: "#34d399", to: "#047857" },
  contracts:     { name: "العقود",               solid: "#16a34a", soft: "#f0fdf4", text: "#15803d", from: "#4ade80", to: "#15803d" },
  employees:     { name: "الموظفين",             solid: "#0891b2", soft: "#ecfeff", text: "#0e7490", from: "#22d3ee", to: "#0e7490" },
  attendance:    { name: "الحضور والانصراف",     solid: "#0284c7", soft: "#f0f9ff", text: "#0369a1", from: "#38bdf8", to: "#0369a1" },
  leaves:        { name: "الإجازات والأذونات",   solid: "#0d9488", soft: "#f0fdfa", text: "#0f766e", from: "#2dd4bf", to: "#0f766e" },
  payroll:       { name: "الرواتب والسلف",       solid: "#b8862f", soft: "#fbf1d9", text: "#8f6620", from: "#f0d08a", to: "#b8862f" },
  letters:       { name: "الصادر والوارد",       solid: "#7c3aed", soft: "#f5f3ff", text: "#6d28d9", from: "#a78bfa", to: "#6d28d9" },
  archive:       { name: "الأرشيف",              solid: "#475569", soft: "#f1f5f9", text: "#334155", from: "#94a3b8", to: "#334155" },
  assets:        { name: "الأصول والعُهد",       solid: "#d97706", soft: "#fffbeb", text: "#b45309", from: "#fbbf24", to: "#b45309" },
  procurement:   { name: "المشتريات والموردين",  solid: "#ea580c", soft: "#fff7ed", text: "#c2410c", from: "#fb923c", to: "#c2410c" },
  announcements: { name: "الإعلانات",            solid: "#7d0000", soft: "#fdf3f3", text: "#7d0000", from: "#dc5757", to: "#7d0000" },
  accounts:      { name: "الحسابات",             solid: "#1b2e5c", soft: "#eef2fa", text: "#1b2e5c", from: "#5a6fa3", to: "#1b2e5c" },
  pr:            { name: "العلاقات العامة",      solid: "#e11d48", soft: "#fff1f2", text: "#be123c", from: "#fb7185", to: "#be123c" },
};

// لون القسم الرئيسي في القائمة الجانبية
export const SECTION_MODULE: Record<string, ModuleKey> = {
  employees: "employees", attendance: "attendance", clients: "clients", requests: "requests",
  "admin-affairs": "letters", accounts: "accounts", pr: "pr",
};

// القسم من رابط الصفحة
export function moduleOfPath(path: string): ModuleKey | null {
  const [a, b] = path.split("/").filter(Boolean);
  if (!a) return null;
  if (a === "requests") return b === "quotes" ? "quotes" : b === "deliverables" ? "deliverables" : "requests";
  if (a === "clients") return b === "contracts" ? "contracts" : "clients";
  if (a === "employees") return b === "leaves" ? "leaves" : b === "payroll" || b === "advances" ? "payroll" : "employees";
  if (a === "attendance") return "attendance";
  if (a === "admin-affairs") return b === "archive" ? "archive" : b === "assets" ? "assets" : b === "procurement" ? "procurement" : "letters";
  if (a === "announcements") return "announcements";
  if (a === "directory") return "employees";
  if (a === "accounts") return "accounts";
  if (a === "pr") return "pr";
  return null;
}
export const moduleColor = (key: ModuleKey | null | undefined) => (key ? MODULE_COLORS[key] : null);

// لون مجموعة نتائج البحث الشامل
export const SEARCH_GROUP_MODULE: Record<string, ModuleKey> = {
  clients: "clients", companies: "clients", transactions: "requests", quotes: "quotes", employees: "employees",
  letters: "letters", assets: "assets", purchases: "procurement", announcements: "announcements",
};
