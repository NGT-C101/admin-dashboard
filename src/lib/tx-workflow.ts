// سير عمل المعاملة: المدة المعيارية للخدمة، خطوات العمل، شروط الانتقال بين المراحل،
// حالة «بانتظار العميل» التي توقف احتساب التأخير، والتصعيد عند التعثر في مرحلة
import type { Prisma, PrismaClient } from "@prisma/client";
import { DAY_MS, riyadhToday } from "./time";
import { externalCommentWhatsapp } from "./transactions";

// المعاملة بانتظار العميل لا تُحتسب متأخرة
export const NOT_WAITING = { waitingSince: null } satisfies Prisma.TransactionWhereInput;
export const overdueWhere = (now = new Date()): Prisma.TransactionWhereInput => ({ stage: { kind: "OPEN" }, dueDate: { lt: now }, waitingSince: null });

export const daysAr = (n: number) => (n === 0 ? "اليوم" : n === 1 ? "يوم واحد" : n === 2 ? "يومان" : n <= 10 ? `${n} أيام` : `${n} يوماً`);
export const daysSince = (d: Date, now = Date.now()) => Math.max(0, Math.floor((now - d.getTime()) / DAY_MS));

// الموعد المستهدف من المدة المعيارية وخطوات العمل الافتراضية عند إنشاء المعاملة
export async function serviceDefaults(db: PrismaClient, serviceTypeId: string | null | undefined, dueDate?: Date | null) {
  if (!serviceTypeId) return {};
  const s = await db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { slaDays: true, steps: true } });
  if (!s) return {};
  return {
    ...(!dueDate && s.slaDays ? { dueDate: new Date(riyadhToday().getTime() + s.slaDays * DAY_MS) } : {}),
    ...(s.steps.length ? { steps: { create: s.steps.map((title, order) => ({ title, order })) } } : {}),
  };
}

// شروط دخول المرحلة: رقم الطلب على المنصة، أو مستند مخرَج مرفوع
type StageReq = { name: string; requirePlatformRef: boolean; requireOutput: boolean };
export async function stageBlock(db: PrismaClient, tx: { id: string; platformRef: string | null }, stage: StageReq) {
  if (stage.requirePlatformRef && !tx.platformRef?.trim()) return `مرحلة «${stage.name}» تتطلب إدخال رقم الطلب على المنصة أولاً (من «تعديل بيانات المعاملة»)`;
  if (stage.requireOutput && !(await db.document.count({ where: { transactionId: tx.id } }))) {
    return `مرحلة «${stage.name}» تتطلب رفع مستند واحد على الأقل في «المخرجات» أولاً`;
  }
  return null;
}

// مستوى التعثر في المرحلة الحالية: 1 تجاوز الحد، 2 ضعفه، 3 ثلاثة أضعافه
export function stuckLevel(t: { stageChangedAt: Date; waitingSince: Date | null; stage: { kind: string; maxDays: number | null } }, now = Date.now()) {
  const max = t.stage.maxDays;
  if (!max || t.stage.kind !== "OPEN" || t.waitingSince) return 0;
  const d = daysSince(t.stageChangedAt, now);
  return d >= max * 3 ? 3 : d >= max * 2 ? 2 : d > max ? 1 : 0;
}

// استئناف العمل بعد انتظار العميل: يُمدَّد الموعد المستهدف وعدّاد المرحلة بقدر أيام الانتظار
export function resumeData(t: { waitingSince: Date | null; dueDate: Date | null; stageChangedAt: Date; pausedDays: number }, now = new Date()) {
  if (!t.waitingSince) return null;
  const waitedMs = Math.max(0, now.getTime() - t.waitingSince.getTime());
  const days = Math.max(0, Math.round((riyadhToday(now).getTime() - riyadhToday(t.waitingSince).getTime()) / DAY_MS));
  return {
    days,
    data: {
      waitingSince: null, waitingReason: null, pausedDays: t.pausedDays + days,
      stageChangedAt: new Date(t.stageChangedAt.getTime() + waitedMs),
      ...(t.dueDate && days ? { dueDate: new Date(t.dueDate.getTime() + days * DAY_MS) } : {}),
    } satisfies Prisma.TransactionUpdateInput,
  };
}

export const WAITING_REASONS = ["نقص مستندات من العميل", "بانتظار سداد الرسوم", "بانتظار توقيع أو تفويض", "بانتظار رد العميل أو قراره", "بانتظار حضور العميل"];
export const GOV_NOTE_KIND_LABELS = { REJECTED: "رفض", INCOMPLETE: "استيفاء نواقص", NOTE: "ملاحظة" } as const;
export const GOV_NOTE_KIND_STYLES = {
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  INCOMPLETE: "bg-amber-50 text-amber-700 ring-amber-200",
  NOTE: "bg-sky-50 text-sky-700 ring-sky-200",
} as const;

// رسالة واتساب للعميل عند انتظار شيء منه
export function waitingWhatsapp(phone: string | null | undefined, d: { clientName: string; title: string; txNo: string; reason: string | null }) {
  return externalCommentWhatsapp({
    phone, clientName: d.clientName, txTitle: d.title, txNo: d.txNo,
    body: `المعاملة متوقفة حالياً بانتظاركم${d.reason ? `: ${d.reason}` : ""}.\nنأمل التكرم بالتجاوب لنتمكن من استكمالها في أقرب وقت.`,
  });
}
