// تحليلات التدفق (منهج كانبان): مخطط التدفق التراكمي، أعمار العمل الجاري، توقع مستوى الخدمة (85%)،
// وتحليل أسباب التأخير (أين ضاع الوقت في المعاملات المتأخرة مقارنةً بالملتزمة)
import { DAY_MS } from "./time";

export type StageEv = { stageId: string; at: Date };
type StageLite = { id: string; kind: string };

// النسبة المئوية (85% مثلاً) — بلا استيفاء: «85% من المعاملات أُنجزت خلال X يوم أو أقل»
export function percentile(a: number[], p: number) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

// لقطات أسبوعية: عدد المعاملات في كل مرحلة جارية + المنجزة تراكمياً منذ بداية الفترة
export function cumulativeFlow(byTx: Map<string, StageEv[]>, stages: StageLite[], weeks: number, now = Date.now()) {
  const kind = new Map(stages.map((s) => [s.id, s.kind]));
  const start = now - weeks * 7 * DAY_MS;
  const points = Array.from({ length: weeks + 1 }, (_, i) => start + i * 7 * DAY_MS);
  return points.map((t) => {
    const counts = new Map<string, number>();
    let done = 0;
    for (const list of byTx.values()) {
      let cur: string | null = null;
      for (const e of list) { if (e.at.getTime() <= t) cur = e.stageId; else break; }
      if (!cur) continue;
      const k = kind.get(cur);
      if (k === "OPEN") counts.set(cur, (counts.get(cur) ?? 0) + 1);
      else if (k === "DONE" && list.some((e) => kind.get(e.stageId) === "DONE" && e.at.getTime() > start && e.at.getTime() <= t)) done++;
    }
    return { at: new Date(t), counts, done };
  });
}

export const AGE_BUCKETS: [number, number, string][] = [[0, 7, "أسبوع فأقل"], [8, 14, "8–14 يوماً"], [15, 30, "15–30 يوماً"], [31, 60, "31–60 يوماً"], [61, Infinity, "أكثر من 60 يوماً"]];
export const ageBucket = (d: number) => AGE_BUCKETS.findIndex(([a, b]) => d >= a && d <= b);

// أيام كل مرحلة جارية في معاملة منجزة (من سجل تغيّر المراحل حتى الإنجاز)
export function daysPerStage(list: StageEv[], openIds: Set<string>) {
  const m = new Map<string, number>();
  list.forEach((e, i) => {
    const next = list[i + 1];
    if (!next || !openIds.has(e.stageId)) return;
    m.set(e.stageId, (m.get(e.stageId) ?? 0) + (next.at.getTime() - e.at.getTime()) / DAY_MS);
  });
  return m;
}

export type CauseTx = { late: boolean; stageDays: Map<string, number>; paused: number; govNotes: number; extensions: number; backMoves: number };

// يقارن متوسط كل عامل بين المتأخرة والملتزمة، ويرتّب العوامل حسب الفرق (الأكبر = حيث ضاع الوقت)
export function rootCauses(list: CauseTx[], stages: { id: string; name: string }[]) {
  const late = list.filter((x) => x.late), ok = list.filter((x) => !x.late);
  const mean = (g: CauseTx[], f: (x: CauseTx) => number) => (g.length ? g.reduce((s, x) => s + f(x), 0) / g.length : 0);
  const rows = [
    ...stages.map((s) => ({ key: s.id, label: `مرحلة «${s.name}»`, unit: "day" as const, f: (x: CauseTx) => x.stageDays.get(s.id) ?? 0 })),
    { key: "paused", label: "بانتظار العميل", unit: "day" as const, f: (x: CauseTx) => x.paused },
    { key: "gov", label: "ملاحظات الجهة الحكومية", unit: "count" as const, f: (x: CauseTx) => x.govNotes },
    { key: "ext", label: "طلبات التأجيل", unit: "count" as const, f: (x: CauseTx) => x.extensions },
    { key: "back", label: "رجوع لمرحلة سابقة (إعادة عمل)", unit: "count" as const, f: (x: CauseTx) => x.backMoves },
  ].map((r) => ({ key: r.key, label: r.label, unit: r.unit, late: mean(late, r.f), ok: mean(ok, r.f) }))
    .map((r) => ({ ...r, diff: r.late - r.ok }))
    .filter((r) => r.late > 0 || r.ok > 0);
  const dayRows = rows.filter((r) => r.unit === "day").sort((a, b) => b.diff - a.diff);
  const countRows = rows.filter((r) => r.unit === "count").sort((a, b) => b.diff - a.diff);
  const lost = dayRows.reduce((s, r) => s + Math.max(0, r.diff), 0);
  return { late: late.length, ok: ok.length, dayRows, countRows, lost };
}
