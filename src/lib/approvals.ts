// صندوق الموافقات — كل قرار ينتظر المستخدم من كل الأقسام في مكان واحد (منطق خالص بلا قاعدة بيانات)

export type ApprovalKind =
  | "leave" | "attendance" | "advance" | "hr" | "violation" | "payroll" | "swap" | "swapPeer"
  | "purchase" | "supply" | "letter"
  | "extension" | "accept"
  | "petty" | "proof" | "referral"
  | "content"
  | "deletion";

export const KIND_LABELS: Record<ApprovalKind, string> = {
  leave: "إجازة أو استئذان",
  attendance: "طلب حضور",
  advance: "سلفة",
  hr: "طلب موارد بشرية",
  violation: "قرار جزاء",
  payroll: "مسير رواتب",
  swap: "تبديل وردية",
  swapPeer: "تبديل وردية مع زميل",
  purchase: "طلب شراء",
  supply: "طلب مستلزمات",
  letter: "خطاب صادر",
  extension: "تأجيل موعد معاملة",
  accept: "استلام معاملة مسندة",
  petty: "مصروف عهدة نقدية",
  proof: "إثبات تحويل من عميل",
  referral: "مكافأة إحالة",
  content: "مادة محتوى",
  deletion: "طلب حذف (موافقة شخصين)",
};

// المجموعات بترتيب العرض
export type ApprovalGroup = "hr" | "admin" | "requests" | "accounts" | "pr";
export const GROUP_LABELS: Record<ApprovalGroup, string> = {
  hr: "الموظفون والحضور",
  admin: "الشؤون الإدارية",
  requests: "المعاملات",
  accounts: "الحسابات",
  pr: "العلاقات العامة",
};
export const GROUP_ORDER: ApprovalGroup[] = ["hr", "requests", "admin", "accounts", "pr"];
export const KIND_GROUP: Record<ApprovalKind, ApprovalGroup> = {
  leave: "hr", attendance: "hr", advance: "hr", hr: "hr", violation: "hr", payroll: "hr", swap: "hr", swapPeer: "hr",
  purchase: "admin", supply: "admin", letter: "admin",
  extension: "requests", accept: "requests",
  petty: "accounts", proof: "accounts", referral: "accounts",
  content: "pr",
  deletion: "admin",
};

export type ApprovalItem = {
  key: string; // kind:id — فريد
  kind: ApprovalKind;
  ref: string; // رقم المرجع
  title: string; // وصف قصير
  who: string | null; // مقدّم الطلب
  since: Date; // منذ متى ينتظر
  href: string; // صفحة القرار في القسم
};

export const LATE_HOURS = 48; // ما ينتظر أكثر من يومين يُبرز ويُذكَّر به

export const waitingHours = (since: Date, now: Date) => Math.max(0, (now.getTime() - since.getTime()) / 3_600_000);
export const isLate = (since: Date, now: Date) => waitingHours(since, now) > LATE_HOURS;

export function waitingText(since: Date, now: Date) {
  const h = Math.floor(waitingHours(since, now));
  if (h < 1) return "منذ أقل من ساعة";
  if (h < 24) return h === 1 ? "منذ ساعة" : h === 2 ? "منذ ساعتين" : h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`;
  const d = Math.floor(h / 24);
  return d === 1 ? "منذ يوم" : d === 2 ? "منذ يومين" : d <= 10 ? `منذ ${d} أيام` : `منذ ${d} يوماً`;
}

// الأقدم أولاً داخل كل مجموعة؛ المجموعات بترتيب ثابت ولا تظهر الفارغة
export function groupApprovals(items: ApprovalItem[]) {
  const sorted = [...items].sort((a, b) => a.since.getTime() - b.since.getTime() || a.key.localeCompare(b.key));
  return GROUP_ORDER.map((g) => ({ group: g, label: GROUP_LABELS[g], items: sorted.filter((i) => KIND_GROUP[i.kind] === g) })).filter((x) => x.items.length > 0);
}

// ملخص الأنواع لشرائح التصفية: [النوع، العدد] بترتيب المجموعات
export function kindCounts(items: ApprovalItem[]) {
  const m = new Map<ApprovalKind, number>();
  for (const i of items) m.set(i.kind, (m.get(i.kind) ?? 0) + 1);
  const order = Object.keys(KIND_LABELS) as ApprovalKind[];
  return GROUP_ORDER.flatMap((g) => order.filter((k) => KIND_GROUP[k] === g && m.has(k)).map((k) => [k, m.get(k)!] as const));
}
