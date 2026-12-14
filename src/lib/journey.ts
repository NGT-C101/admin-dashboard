// رحلة المستثمر: المراحل الافتراضية والحالة الفعلية لكل مرحلة (المرتبطة بمعاملة تتبع حالتها)
import type { JourneyStatus, StageKind } from "@prisma/client";

export const DEFAULT_JOURNEY = [
  "الاستحواذ على الكيان الخارجي",
  "إصدار رخصة الاستثمار",
  "عقد التأسيس والسجل التجاري",
  "الربط بالجهات الحكومية",
  "فتح الحساب البنكي",
  "تجهيز المقر والتراخيص",
  "التشغيل الفعلي",
];

export const JOURNEY_STATUS_LABELS: Record<JourneyStatus, string> = { PENDING: "لم تبدأ", IN_PROGRESS: "جارية", DONE: "مكتملة", SKIPPED: "لا تنطبق" };

type Stage = {
  status: JourneyStatus; doneAt: Date | null;
  transaction: { stage: { kind: StageKind }; stageChangedAt: Date } | null;
};

/** المرحلة المرتبطة بمعاملة: تكتمل باكتمالها، وتصبح جارية ما دامت المعاملة مفتوحة (ما لم تُسجَّل مكتملة يدوياً) */
export function effectiveStage<T extends Stage>(s: T): { status: JourneyStatus; doneAt: Date | null; auto: boolean; txCancelled: boolean } {
  const tx = s.transaction;
  if (tx && s.status !== "SKIPPED") {
    if (tx.stage.kind === "DONE") return { status: "DONE", doneAt: s.doneAt ?? tx.stageChangedAt, auto: s.status !== "DONE", txCancelled: false };
    if (tx.stage.kind === "OPEN" && s.status !== "DONE") return { status: "IN_PROGRESS", doneAt: null, auto: s.status !== "IN_PROGRESS", txCancelled: false };
    if (tx.stage.kind === "CANCELLED") return { status: s.status, doneAt: s.doneAt, auto: false, txCancelled: true };
  }
  return { status: s.status, doneAt: s.doneAt, auto: false, txCancelled: false };
}

export function journeySummary(statuses: JourneyStatus[]) {
  const counted = statuses.filter((s) => s !== "SKIPPED");
  const done = counted.filter((s) => s === "DONE").length;
  return { total: counted.length, done, pct: counted.length ? Math.round((done / counted.length) * 100) : 0 };
}
