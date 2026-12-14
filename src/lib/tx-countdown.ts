// عداد التنفيذ: المتبقي على الموعد المستهدف أو أيام التأخر، ونسبة المدة المنقضية، والتصعيد التالي
import { DAY_MS, riyadhToday } from "./time";
import { DUE_ESCALATION, daysAr } from "./tx-workflow";

export type Countdown = {
  state: "left" | "today" | "late" | "waiting" | "done" | "cancelled" | "none";
  days: number;
  elapsedPct: number | null; // من تاريخ الفتح إلى الموعد
  label: string;
  hint?: string;
};

// «بعد يومين» لا «بعد يومان»
const after = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : daysAr(n));

type In = { createdAt: Date; dueDate: Date | null; waitingSince: Date | null; stageChangedAt: Date; stage: { kind: string } };

export function txCountdown(t: In, now = new Date()): Countdown {
  const today = riyadhToday(now);
  const start = riyadhToday(t.createdAt);
  const due = t.dueDate ? riyadhToday(t.dueDate) : null;
  const span = due ? Math.max(1, (due.getTime() - start.getTime()) / DAY_MS) : null;
  const elapsed = span ? Math.min(100, Math.max(0, Math.round(((today.getTime() - start.getTime()) / DAY_MS / span) * 100))) : null;

  if (t.stage.kind === "DONE") {
    const took = Math.max(0, Math.round((riyadhToday(t.stageChangedAt).getTime() - start.getTime()) / DAY_MS));
    const late = due ? Math.round((riyadhToday(t.stageChangedAt).getTime() - due.getTime()) / DAY_MS) : 0;
    return { state: "done", days: took, elapsedPct: 100, label: `أُنجزت خلال ${daysAr(took)}`, hint: due ? (late > 0 ? `بعد موعدها بـ${daysAr(late)}` : "في موعدها") : undefined };
  }
  if (t.stage.kind !== "OPEN") return { state: "cancelled", days: 0, elapsedPct: null, label: "ملغاة" };
  if (t.waitingSince) {
    const d = Math.max(0, Math.floor((now.getTime() - t.waitingSince.getTime()) / DAY_MS));
    return { state: "waiting", days: d, elapsedPct: elapsed, label: "العداد متوقف", hint: `بانتظار العميل منذ ${daysAr(d)} — تُضاف أيام الانتظار للموعد عند الاستئناف` };
  }
  if (!due) return { state: "none", days: 0, elapsedPct: null, label: "بلا موعد مستهدف", hint: "حدّد موعداً ليبدأ العداد والتصعيد التلقائي" };
  const left = Math.round((due.getTime() - today.getTime()) / DAY_MS);
  if (left > 0) return { state: "left", days: left, elapsedPct: elapsed, label: `متبقٍ ${daysAr(left)}` };
  if (left === 0) return { state: "today", days: 0, elapsedPct: 100, label: "موعدها اليوم" };
  const late = -left;
  const next = DUE_ESCALATION.find((x) => x > late);
  const who = next === DUE_ESCALATION[1] ? "المدير المباشر" : "إدارة المعاملات";
  return {
    state: "late", days: late, elapsedPct: 100, label: `متأخرة ${daysAr(late)}`,
    hint: next ? `تُصعَّد تلقائياً إلى ${who} بعد ${after(next - late)}` : "صُعِّدت إلى المدير المباشر وإدارة المعاملات",
  };
}
