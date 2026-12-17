// مركز المهام (منطق خالص): المهام العامة + ما يُسند للموظف من بقية الأقسام في قائمة واحدة مرتبة بالاستحقاق
import type { TaskPriority, TaskRepeat, TaskStatus } from "@prisma/client";

export const taskNumber = (n: number) => `TS-${String(n).padStart(4, "0")}`;

export const PRIORITY_LABELS: Record<TaskPriority, string> = { LOW: "منخفضة", NORMAL: "عادية", HIGH: "مرتفعة", URGENT: "عاجلة" };
export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  LOW: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  NORMAL: "bg-sky-50 text-sky-700 ring-sky-200",
  HIGH: "bg-amber-50 text-amber-800 ring-amber-200",
  URGENT: "bg-rose-50 text-rose-700 ring-rose-200",
};
export const PRIORITY_RANK: Record<TaskPriority, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
export const STATUS_LABELS: Record<TaskStatus, string> = { OPEN: "مفتوحة", DONE: "منجزة", CANCELLED: "ملغاة" };
export const REPEAT_LABELS: Record<TaskRepeat, string> = { NONE: "لا تتكرر", DAILY: "يومياً", WEEKLY: "أسبوعياً", MONTHLY: "شهرياً" };

// مصادر البنود في المركز
export type Source = "task" | "tx" | "followup" | "meeting" | "complaint" | "handoff" | "risk" | "event" | "deal" | "onboarding" | "dev";
export const SOURCE_LABELS: Record<Source, string> = {
  task: "مهمة", tx: "معاملة", followup: "متابعة عميل", meeting: "بند محضر اجتماع", complaint: "شكوى", handoff: "إسناد من إدارة", risk: "إجراء خطر",
  event: "مهمة فعالية", deal: "خطوة صفقة", onboarding: "تهيئة / إنهاء خدمة", dev: "خطة تطوير",
};
export const SOURCE_ORDER: Source[] = ["task", "tx", "followup", "meeting", "complaint", "handoff", "deal", "event", "risk", "onboarding", "dev"];

export type Bucket = "overdue" | "today" | "week" | "later" | "none";
export const BUCKET_LABELS: Record<Bucket, string> = { overdue: "متأخرة", today: "اليوم", week: "خلال 7 أيام", later: "لاحقاً", none: "بلا موعد" };
export const BUCKET_ORDER: Bucket[] = ["overdue", "today", "week", "later", "none"];
const DAY = 86400000;

/** مجموعة البند حسب موعده (التواريخ أيام UTC بلا وقت) */
export function bucketOf(due: Date | null, today: Date): Bucket {
  if (!due) return "none";
  const d = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const t = today.getTime();
  if (d < t) return "overdue";
  if (d === t) return "today";
  return d <= t + 7 * DAY ? "week" : "later";
}

/** الموعد التالي لمهمة متكررة: بعد موعدها (أو اليوم إن لم يكن لها موعد)، ولا يقع في الماضي */
export function nextDue(due: Date | null, repeat: TaskRepeat, today: Date): Date | null {
  if (repeat === "NONE") return null;
  const base = due ?? today;
  // الشهري يحافظ على يوم الشهر الأصلي (31 ← آخر الشهر القصير ثم 31 مجدداً)
  const at = (k: number) => {
    if (repeat === "DAILY") return new Date(base.getTime() + k * DAY);
    if (repeat === "WEEKLY") return new Date(base.getTime() + 7 * k * DAY);
    const y = base.getUTCFullYear(), m = base.getUTCMonth() + k;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(base.getUTCDate(), last)));
  };
  let k = 1, d = at(k);
  while (d <= today && k < 4000) d = at(++k);
  return d;
}

export type CheckItem = { t: string; d: boolean };
export function parseChecklist(v: unknown): CheckItem[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => x && typeof x.t === "string" && x.t.trim()).map((x) => ({ t: String(x.t).slice(0, 200), d: !!x.d })).slice(0, 30);
}
/** قائمة التحقق من نص (سطر لكل بند) مع الحفاظ على ما أُنجز من البنود نفسها */
export function checklistFromText(text: string, prev: CheckItem[] = []): CheckItem[] {
  const done = new Set(prev.filter((x) => x.d).map((x) => x.t));
  return text.split("\n").map((l) => l.trim().slice(0, 200)).filter(Boolean).slice(0, 30).map((t) => ({ t, d: done.has(t) }));
}
export const checklistProgress = (c: CheckItem[]) => ({ done: c.filter((x) => x.d).length, total: c.length });

export type Item = {
  key: string; source: Source; title: string; sub?: string; due: Date | null; href: string;
  priority?: TaskPriority; taskId?: string; mine?: boolean; progress?: { done: number; total: number };
};

/** الترتيب: المجموعة، ثم الأولوية، ثم الموعد */
export function sortItems(items: Item[], today: Date): Item[] {
  const b = (i: Item) => BUCKET_ORDER.indexOf(bucketOf(i.due, today));
  return [...items].sort((x, y) => b(x) - b(y) || PRIORITY_RANK[x.priority ?? "NORMAL"] - PRIORITY_RANK[y.priority ?? "NORMAL"] || (x.due?.getTime() ?? Infinity) - (y.due?.getTime() ?? Infinity));
}

export function groupItems(items: Item[], today: Date) {
  const g = new Map<Bucket, Item[]>(BUCKET_ORDER.map((k) => [k, []]));
  for (const i of sortItems(items, today)) g.get(bucketOf(i.due, today))!.push(i);
  return g;
}
