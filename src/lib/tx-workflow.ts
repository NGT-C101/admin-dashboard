// سير عمل المعاملة: المدة المعيارية للخدمة، خطوات العمل، شروط الانتقال بين المراحل،
// حالة «بانتظار العميل» التي توقف احتساب التأخير، والتصعيد عند التعثر في مرحلة
import { missingChecks, readChecks } from "./service-checklist";
import type { Prisma, PrismaClient } from "@prisma/client";
import { companyTier, getSlaPolicy, scaleDays, tierDueDays } from "./client-sla";
import { DAY_MS, riyadhToday } from "./time";
import { externalCommentWhatsapp } from "./transactions";
import { fillVars } from "./tx-labels";
import { stepDetails } from "./tx-path";

// المعاملة بانتظار العميل لا تُحتسب متأخرة
export const NOT_WAITING = { waitingSince: null } satisfies Prisma.TransactionWhereInput;
export const overdueWhere = (now = new Date()): Prisma.TransactionWhereInput => ({ stage: { kind: "OPEN" }, dueDate: { lt: now }, waitingSince: null });
// تصعيد التأخر عن الموعد: بعد يوم → المسؤول، 3 أيام → المدير المباشر، 7 أيام → إدارة المعاملات
export const DUE_ESCALATION = [1, 3, 7] as const;
// «متوقفة»: جارية، غير متأخرة ولا بانتظار العميل، ولم يُسجَّل عليها أي حدث منذ STALLED_DAYS يوماً
export const STALLED_DAYS = 14;
export const stalledWhere = (now = new Date()): Prisma.TransactionWhereInput => {
  const since = new Date(now.getTime() - STALLED_DAYS * DAY_MS);
  return {
    stage: { kind: "OPEN" }, waitingSince: null, createdAt: { lt: since },
    OR: [{ dueDate: null }, { dueDate: { gte: now } }],
    events: { none: { createdAt: { gte: since } } },
  };
};

export const daysAr = (n: number) => (n === 0 ? "اليوم" : n === 1 ? "يوم واحد" : n === 2 ? "يومان" : n <= 10 ? `${n} أيام` : `${n} يوماً`);
export const daysSince = (d: Date, now = Date.now()) => Math.max(0, Math.floor((now - d.getTime()) / DAY_MS));

// الموعد المستهدف من المدة المعيارية وخطوات العمل الافتراضية عند إنشاء المعاملة
// مع الشركة: يُعدَّل الموعد حسب مستوى خدمة العميل (ذهبي/فضي/عادي)
export async function serviceDefaults(db: PrismaClient, serviceTypeId: string | null | undefined, dueDate?: Date | null, companyId?: string | null) {
  if (!serviceTypeId) return {};
  const s = await db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { slaDays: true, steps: true, stepDetails: true, sequentialSteps: true } });
  if (!s) return {};
  const det = stepDetails(s.stepDetails);
  let days = s.slaDays ?? 0;
  if (!dueDate && days && companyId) {
    const tier = await companyTier(db, companyId);
    if (tier !== "STANDARD") days = tierDueDays(days, (await getSlaPolicy(db))[tier].duePct);
  }
  return {
    ...(!dueDate && days ? { dueDate: new Date(riyadhToday().getTime() + days * DAY_MS) } : {}),
    ...(s.steps.length ? {
      sequentialSteps: s.sequentialSteps,
      steps: { create: s.steps.map((title, order) => ({ title, order, description: det[order]?.d ?? null, days: det[order]?.days ?? null })) },
    } : {}),
  };
}

// شروط دخول المرحلة: رقم الطلب على المنصة، أو مستند مخرَج مرفوع
type StageReq = { name: string; requirePlatformRef: boolean; requireOutput: boolean; requireReview?: boolean; requireChecklist?: boolean; kind?: string };
export async function stageBlock(db: PrismaClient, tx: { id: string; platformRef: string | null }, stage: StageReq) {
  if (stage.requirePlatformRef && !tx.platformRef?.trim()) return `مرحلة «${stage.name}» تتطلب إدخال رقم الطلب على المنصة أولاً (من «تعديل بيانات المعاملة»)`;
  if (stage.requireOutput && !(await db.document.count({ where: { transactionId: tx.id } }))) {
    return `مرحلة «${stage.name}» تتطلب رفع مستند واحد على الأقل في «المخرجات» أولاً`;
  }
  if (stage.requireReview) {
    const last = await db.txReview.findFirst({ where: { transactionId: tx.id }, orderBy: { createdAt: "desc" }, select: { approved: true } });
    if (!last?.approved) return `مرحلة «${stage.name}» تتطلب موافقة مراجعة الجودة أولاً (بطاقة «مراجعة قبل التسليم»)`;
  }
  if (stage.requireChecklist) {
    const t = await db.transaction.findUnique({ where: { id: tx.id }, select: { checks: true, serviceType: { select: { checklist: true } } } });
    const left = missingChecks(t?.serviceType?.checklist ?? [], readChecks(t?.checks));
    if (left.length) return `مرحلة «${stage.name}» تتطلب تأشير كل بنود قائمة الفحص قبل التقديم (باقي ${left.length}: ${left.slice(0, 2).join("، ")}${left.length > 2 ? "…" : ""})`;
  }
  // لا تُغلق المعاملة الأم مكتملةً وفرعياتها جارية
  if (stage.kind === "DONE") {
    const open = await db.transaction.count({ where: { parentId: tx.id, stage: { kind: "OPEN" } } });
    if (open) return `لا يمكن إكمال المعاملة الأم قبل إنهاء معاملاتها الفرعية (${open} جارية)`;
  }
  return null;
}

// مستوى التعثر في المرحلة الحالية: 1 تجاوز الحد، 2 ضعفه، 3 ثلاثة أضعافه
// escalatePct: نسبة الحد حسب مستوى خدمة العميل (100 = الحد المعتاد)
export function stuckLevel(t: { stageChangedAt: Date; waitingSince: Date | null; stage: { kind: string; maxDays: number | null } }, now = Date.now(), escalatePct = 100) {
  const max = t.stage.maxDays && escalatePct !== 100 ? scaleDays(t.stage.maxDays, escalatePct) : t.stage.maxDays;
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

export function stageUpdateWhatsapp(phone: string | null | undefined, d: {
  clientName: string; title: string; txNo: string; stageName: string; clientNote: string | null; url: string | null; vars: Record<string, string | null | undefined>;
}) {
  const body = d.clientNote ? fillVars(d.clientNote, d.vars) : `تم تحديث حالة المعاملة إلى «${d.stageName}».`;
  return externalCommentWhatsapp({
    phone, clientName: d.clientName, txTitle: d.title, txNo: d.txNo,
    body: d.url && !body.includes(d.url) ? `${body}\nلمتابعة حالة المعاملة: ${d.url}` : body,
  });
}
