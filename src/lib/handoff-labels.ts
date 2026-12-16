// الإسناد بين الإدارات — تسميات وألوان (آمنة للعميل)
import type { HandoffKind, HandoffStatus } from "@prisma/client";

export const handoffNumber = (n: number) => `HO-${String(n).padStart(4, "0")}`;

export const HANDOFF_KIND_LABELS: Record<HandoffKind, string> = { TRANSFER: "تحويل المعاملة", REQUEST: "طلب داخلي" };
export const HANDOFF_STATUS_LABELS: Record<HandoffStatus, string> = {
  OPEN: "بانتظار الإدارة", DONE: "أُنجز", REJECTED: "اعتذرت الإدارة", CANCELLED: "أُلغي",
};
export const HANDOFF_STATUS_STYLES: Record<HandoffStatus, string> = {
  OPEN: "bg-amber-50 text-amber-800 ring-amber-200",
  DONE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

// قالب طلب داخلي يُنشأ تلقائياً مع معاملة الخدمة
export type HandoffTemplate = { sectionId: string; unitId?: string | null; task: string; days?: number | null };
export function readTemplates(v: unknown): HandoffTemplate[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    if (typeof o.sectionId !== "string" || typeof o.task !== "string" || !o.task.trim()) return [];
    const days = typeof o.days === "number" && o.days > 0 && o.days <= 60 ? Math.round(o.days) : null;
    return [{ sectionId: o.sectionId, unitId: typeof o.unitId === "string" && o.unitId ? o.unitId : null, task: o.task.trim().slice(0, 500), days }];
  });
}

// أيام العمل في المملكة: الأحد–الخميس
export function addWorkDays(from: Date, days: number) {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 5 && w !== 6) left--;
  }
  return d;
}

// عضو في دليل الإسناد: يظهر عند اختيار القسم ثم الإدارة
export type DirMember = {
  userId: string | null; name: string; jobTitle: string; unitId: string | null;
  open: number; away: boolean; manager: boolean; canTake: boolean; // canTake = له صلاحية تعديل المعاملات (للتحويل)
};
export type DirSection = { id: string; name: string; icon: string; days: number | null; units: { id: string; name: string }[]; members: DirMember[] };
