// أسطول السيارات — منطق خالص: حالة الوثائق، موعد الصيانة، استهلاك الوقود، تكلفة الكيلومتر، التحقق من الرحلة
import type { FuelType, IncidentKind, VehicleLogKind } from "@prisma/client";
import { DAY_MS } from "./time";

export const FUEL_LABELS: Record<FuelType, string> = { PETROL91: "بنزين 91", PETROL95: "بنزين 95", DIESEL: "ديزل", HYBRID: "هجين", ELECTRIC: "كهربائي" };
export const LOG_LABELS: Record<VehicleLogKind, string> = { FUEL: "وقود", SERVICE: "صيانة دورية", REPAIR: "إصلاح", TIRES: "إطارات", WASH: "غسيل", OTHER: "أخرى" };
export const INCIDENT_LABELS: Record<IncidentKind, string> = { VIOLATION: "مخالفة مرورية", ACCIDENT: "حادث", DAMAGE: "تلفيات" };
// فئة المصروف عند الترحيل إلى الحسابات
export const LOG_EXPENSE_CATEGORY: Record<VehicleLogKind, string> = {
  FUEL: "وقود ومحروقات", SERVICE: "صيانة السيارات", REPAIR: "صيانة السيارات", TIRES: "صيانة السيارات", WASH: "مصروفات السيارات", OTHER: "مصروفات السيارات",
};
export const DOCS = [
  { key: "registrationExpiry", label: "الاستمارة" },
  { key: "insuranceExpiry", label: "التأمين" },
  { key: "inspectionExpiry", label: "الفحص الدوري" },
] as const;
export type DocKey = (typeof DOCS)[number]["key"];

export const DOC_SOON_DAYS = 30;
export type DocState = "missing" | "expired" | "soon" | "ok";
export function docState(expiry: Date | null | undefined, today: Date): DocState {
  if (!expiry) return "missing";
  if (expiry < today) return "expired";
  return expiry.getTime() - today.getTime() <= DOC_SOON_DAYS * DAY_MS ? "soon" : "ok";
}
export const DOC_STYLES: Record<DocState, string> = {
  missing: "bg-neutral-100 text-neutral-500", expired: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  soon: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", ok: "bg-emerald-50 text-emerald-800",
};
export const daysTo = (d: Date, today: Date) => Math.round((d.getTime() - today.getTime()) / DAY_MS);

// الصيانة الدورية: كل X كم أو كل Y شهر، أيهما أسبق
export function serviceDue(v: { odometer: number; serviceEveryKm: number | null; serviceEveryMonths: number | null; lastServiceKm: number | null; lastServiceDate: Date | null }, today: Date) {
  const dueKm = v.serviceEveryKm && v.lastServiceKm !== null ? v.lastServiceKm + v.serviceEveryKm : null;
  let dueDate: Date | null = null;
  if (v.serviceEveryMonths && v.lastServiceDate) {
    const d = new Date(v.lastServiceDate);
    d.setUTCMonth(d.getUTCMonth() + v.serviceEveryMonths);
    dueDate = d;
  }
  const kmLeft = dueKm !== null ? dueKm - v.odometer : null;
  const daysLeft = dueDate ? daysTo(dueDate, today) : null;
  const overdue = (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft < 0);
  const soon = !overdue && ((kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 14));
  return { dueKm, dueDate, kmLeft, daysLeft, overdue, soon, unknown: dueKm === null && dueDate === null };
}

// استهلاك الوقود (كم/لتر): بين تعبئتين كاملتين متتاليتين لهما قراءة عداد — اللترات تُنسب للمسافة قبلها
export function fuelEconomy(fills: { odometer: number | null; liters: number | null }[]) {
  const pts = fills.filter((f) => f.odometer !== null && f.liters !== null && f.liters > 0).sort((a, b) => a.odometer! - b.odometer!);
  if (pts.length < 2) return null;
  const km = pts[pts.length - 1].odometer! - pts[0].odometer!;
  const liters = pts.slice(1).reduce((s, f) => s + f.liters!, 0);
  return km > 0 && liters > 0 ? Math.round((km / liters) * 10) / 10 : null;
}

export function costPerKm(totalCost: number, km: number) {
  return km > 0 ? Math.round((totalCost / km) * 100) / 100 : null;
}

export const MAX_TRIP_KM = 2000;
export function tripError(startKm: number, endKm: number) {
  if (!Number.isInteger(startKm) || !Number.isInteger(endKm) || startKm < 0) return "قراءتا العداد أرقام صحيحة";
  if (endKm <= startKm) return "قراءة العداد عند العودة يجب أن تكون أكبر من قراءة الانطلاق";
  if (endKm - startKm > MAX_TRIP_KM) return `المسافة تتجاوز ${MAX_TRIP_KM} كم — راجع القراءتين`;
  return null;
}

// رقم اللوحة: توحيد المسافات (مثال: «أ ب ج 1234»)
export const normalizePlate = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
