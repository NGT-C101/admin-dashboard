// الالتزامات النظامية للشركة ومؤشر الامتثال (ملف عادي — تستخدمه مكونات العميل أيضاً)
import type { ComplianceKind } from "@prisma/client";

export type StdItem = { kind: Exclude<ComplianceKind, "OTHER">; title: string; expires: boolean; services: string[]; hint?: string };
// البنود الثابتة لكل شركة (السجل التجاري يُحسب من بيانات الشركة نفسها)
export const STANDARD: StdItem[] = [
  { kind: "MUNICIPAL", title: "رخصة البلدية", expires: true, services: ["تجديد رخصة نشاط تجاري", "رخصة نشاط"] },
  { kind: "CIVIL_DEFENSE", title: "ترخيص الدفاع المدني", expires: true, services: ["تجديد ترخيص الدفاع المدني", "الدفاع المدني"] },
  { kind: "ZAKAT", title: "شهادة الزكاة والدخل", expires: true, services: ["شهادة الزكاة", "الزكاة"] },
  { kind: "GOSI", title: "شهادة التأمينات الاجتماعية", expires: true, services: ["شهادة التأمينات", "التأمينات"] },
  { kind: "SAUDIZATION", title: "شهادة السعودة", expires: true, services: ["شهادة السعودة", "السعودة"] },
  { kind: "CHAMBER", title: "اشتراك الغرفة التجارية", expires: true, services: ["الغرفة التجارية", "الغرفة"] },
  { kind: "NATIONAL_ADDRESS", title: "العنوان الوطني", expires: true, services: ["العنوان الوطني"] },
  { kind: "VAT", title: "شهادة التسجيل في ضريبة القيمة المضافة", expires: false, services: ["ضريبة القيمة المضافة"], hint: "إن لم تكن الشركة ملزمة بالتسجيل اختر «لا ينطبق»" },
  { kind: "WAGE_PROTECTION", title: "الالتزام بحماية الأجور", expires: false, services: ["حماية الأجور"], hint: "سجّل تاريخ آخر رفع للرواتب على مُدد" },
];
export const CR_TITLE = "السجل التجاري";
export const COMPLIANCE_SOON_DAYS = 30;

export type ItemState = "ok" | "soon" | "expired" | "missing" | "na";
export const ITEM_STATE_LABELS: Record<ItemState, string> = { ok: "ساري", soon: "ينتهي قريباً", expired: "منتهٍ", missing: "غير مسجّل", na: "لا ينطبق" };
export const ITEM_STATE_STYLES: Record<ItemState, string> = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  soon: "bg-amber-50 text-amber-800 ring-amber-200",
  expired: "bg-rose-50 text-rose-700 ring-rose-200",
  missing: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  na: "bg-neutral-100 text-neutral-500 ring-neutral-200",
};

type Rec = { expiryDate: Date | null; issueDate: Date | null; number: string | null; notApplicable: boolean };
export function itemState(r: Rec | null | undefined, expires: boolean, today: Date): ItemState {
  if (!r) return "missing";
  if (r.notApplicable) return "na";
  if (!expires) return r.issueDate || r.number || r.expiryDate ? "ok" : "missing";
  if (!r.expiryDate) return r.issueDate || r.number ? "ok" : "missing";
  const left = Math.round((r.expiryDate.getTime() - today.getTime()) / 86400000);
  return left < 0 ? "expired" : left <= COMPLIANCE_SOON_DAYS ? "soon" : "ok";
}

// مؤشر الامتثال 0–100: ساري = 1، قريب الانتهاء = نصف، منتهٍ أو غير مسجّل = صفر (ما لا ينطبق لا يُحسب)
export function complianceScore(states: ItemState[]) {
  const counted = states.filter((s) => s !== "na");
  if (!counted.length) return null;
  const pts = counted.reduce((n, s) => n + (s === "ok" ? 1 : s === "soon" ? 0.5 : 0), 0);
  return Math.round((pts / counted.length) * 100);
}
export const scoreTone = (s: number | null) => (s == null ? "#a8a29e" : s >= 80 ? "#10B981" : s >= 50 ? "#D4A548" : "#E11D48");

// كل بنود الشركة بحالاتها: السجل التجاري + الثابتة + الأخرى
export function companyItems<T extends Rec & { id: string; kind: ComplianceKind; title: string }>(
  company: { crExpiry: Date | null; crNumber: string | null }, records: T[], today: Date,
) {
  const byKind = new Map(records.filter((r) => r.kind !== "OTHER").map((r) => [r.kind, r]));
  const cr = { expiryDate: company.crExpiry, issueDate: null, number: company.crNumber, notApplicable: false };
  return [
    { key: "CR", kind: null, title: CR_TITLE, expires: true, record: null as T | null, view: cr, state: itemState(company.crExpiry || company.crNumber ? cr : null, true, today), services: ["تجديد السجل", "تحديث السجل التجاري"], hint: undefined as string | undefined },
    ...STANDARD.map((s) => {
      const r = byKind.get(s.kind) ?? null;
      return { key: s.kind, kind: s.kind, title: s.title, expires: s.expires, record: r, view: r, state: itemState(r, s.expires, today), services: s.services, hint: s.hint };
    }),
    ...records.filter((r) => r.kind === "OTHER").map((r) => ({ key: r.id, kind: "OTHER" as const, title: r.title, expires: true, record: r, view: r, state: itemState(r, true, today), services: [] as string[], hint: undefined })),
  ];
}
