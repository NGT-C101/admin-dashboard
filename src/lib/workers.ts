// عمالة الشركات: التسميات وحالات الانتهاء (ملف عادي — تستخدمه مكونات العميل أيضاً)
import type { WorkerStatus } from "@prisma/client";

export const WORKER_STATUS_LABELS: Record<WorkerStatus, string> = {
  ACTIVE: "على رأس العمل", VACATION: "في إجازة", ABSCONDED: "بلاغ تغيب", TRANSFERRED: "نُقلت خدماته", EXITED: "خروج نهائي",
};
export const WORKER_STATUS_STYLES: Record<WorkerStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  VACATION: "bg-sky-50 text-sky-700 ring-sky-200",
  ABSCONDED: "bg-rose-50 text-rose-700 ring-rose-200",
  TRANSFERRED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  EXITED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
// العمالة التي نتابع وثائقها (من نُقلت خدماته أو غادر نهائياً لا نتابعه)
export const TRACKED_STATUSES: WorkerStatus[] = ["ACTIVE", "VACATION", "ABSCONDED"];
export const WORKER_SOON_DAYS = 60;

export const WORKER_DOCS = [
  ["iqamaExpiry", "الإقامة"],
  ["workPermitExpiry", "رخصة العمل"],
  ["insuranceExpiry", "التأمين الطبي"],
  ["passportExpiry", "الجواز"],
] as const;
export type WorkerDocKey = (typeof WORKER_DOCS)[number][0];

export type ExpiryState = "expired" | "soon" | "ok";
const DAY = 86400000;
export function expiryState(d: Date | null | undefined, today: Date, soon = WORKER_SOON_DAYS): ExpiryState | null {
  if (!d) return null;
  const left = Math.round((d.getTime() - today.getTime()) / DAY);
  return left < 0 ? "expired" : left <= soon ? "soon" : "ok";
}
export const EXPIRY_STYLES: Record<ExpiryState, string> = {
  expired: "text-rose-600 font-semibold", soon: "text-amber-600 font-semibold", ok: "text-neutral-700",
};

// أقرب وثيقة تنتهي (للترتيب والتنبيه)
export function nearestExpiry(w: Record<WorkerDocKey, Date | null>) {
  let best: { key: WorkerDocKey; label: string; date: Date } | null = null;
  for (const [key, label] of WORKER_DOCS) {
    const d = w[key];
    if (d && (!best || d < best.date)) best = { key, label, date: d };
  }
  return best;
}

export const validIqama = (v: string) => /^2\d{9}$/.test(v);
