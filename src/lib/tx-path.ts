// مسار التنفيذ الذكي: حالة كل خطوة (منجزة، جارية، مقفلة، متاحة)، المدة المستهدفة لكل خطوة وتأخرها،
// وقفل التسلسل (لا تُنجز خطوة قبل ما قبلها، ولا يُلغى إنجاز خطوة بعدها خطوة منجزة)
import { DAY_MS } from "./time";

export type StepDetail = { d?: string; days?: number };
export type PathItem = { t: string; d?: string; days?: number };

// تفاصيل المسار المخزنة في الخدمة (JSON) بنفس ترتيب العناوين
export function stepDetails(json: unknown): StepDetail[] {
  if (!Array.isArray(json)) return [];
  return json.map((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const days = Number(o.days);
    return { d: typeof o.d === "string" && o.d.trim() ? o.d.trim().slice(0, 300) : undefined, days: Number.isInteger(days) && days >= 1 && days <= 365 ? days : undefined };
  });
}

// مسار الخدمة كاملاً (عنوان + وصف + مدة) لمحرر المسار
export function servicePath(s: { steps: string[]; stepDetails: unknown }): PathItem[] {
  const det = stepDetails(s.stepDetails);
  return s.steps.map((t, i) => ({ t, ...det[i] }));
}

// قراءة المسار المرسل من المحرر وتنقيته
export function parsePath(raw: string): PathItem[] {
  let v: unknown;
  try { v = JSON.parse(raw || "[]"); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const det = stepDetails(v);
  return v.map((x, i) => ({ t: String((x as { t?: unknown })?.t ?? "").replace(/\s+/g, " ").trim().slice(0, 200), ...det[i] }))
    .filter((x) => x.t).slice(0, 30);
}

export type StepStatus = "done" | "current" | "locked" | "todo";
type S = { id: string; order: number; title: string; description: string | null; days: number | null; doneAt: Date | null };
export type StepView<T extends S> = T & { status: StepStatus; since: Date | null; inDays: number | null; late: boolean };

export function pathState<T extends S>(steps: T[], o: { sequential: boolean; createdAt: Date; open: boolean; now?: Date }): StepView<T>[] {
  const now = (o.now ?? new Date()).getTime();
  const sorted = [...steps].sort((a, b) => a.order - b.order);
  const firstTodo = sorted.findIndex((s) => !s.doneAt);
  // بداية الخطوة الجارية: آخر إنجاز قبلها، وإلا تاريخ فتح المعاملة
  const lastDone = sorted.slice(0, Math.max(0, firstTodo)).reduce<Date | null>((m, s) => (s.doneAt && (!m || s.doneAt > m) ? s.doneAt : m), null);
  return sorted.map((s, i) => {
    let status: StepStatus = s.doneAt ? "done" : i === firstTodo ? "current" : o.sequential ? "locked" : "todo";
    if (!o.open && !s.doneAt) status = "todo";
    const since = status === "current" && o.open ? (lastDone ?? o.createdAt) : null;
    const inDays = since ? Math.max(0, Math.floor((now - since.getTime()) / DAY_MS)) : null;
    return { ...s, status, since, inDays, late: !!(since && s.days && inDays! > s.days) };
  });
}

// منع الإنجاز خارج التسلسل: رسالة المنع أو null
export function stepToggleBlock(steps: { id: string; order: number; title: string; doneAt: Date | null }[], id: string, sequential: boolean) {
  if (!sequential) return null;
  const sorted = [...steps].sort((a, b) => a.order - b.order);
  const i = sorted.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const s = sorted[i];
  if (!s.doneAt) {
    const before = sorted.slice(0, i).find((x) => !x.doneAt);
    return before ? `المسار متسلسل: أنجز «${before.title}» أولاً` : null;
  }
  const after = sorted.slice(i + 1).find((x) => x.doneAt);
  return after ? `المسار متسلسل: ألغِ إنجاز «${after.title}» أولاً` : null;
}
