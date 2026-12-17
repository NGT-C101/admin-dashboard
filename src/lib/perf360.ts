// تقييم 360 — دوال حسابية خالصة (تُختبر دون قاعدة بيانات)

// المعايير التي يقيّمها الزملاء (ما يراه الزميل فعلاً في العمل اليومي)
export const PEER_KEYS = ["quality", "service", "teamwork", "initiative"] as const;
// لا تُعرض آراء الزملاء إلا بعد اكتمال رأيين على الأقل حتى لا يُعرف صاحب الرأي
export const PEER_MIN_SHOWN = 2;
export const PEER_MAX = 6;

type ScoreMap = Record<string, number | undefined>;

export function avgScores(scores: ScoreMap | null | undefined, keys?: readonly string[]) {
  if (!scores) return null;
  const vals = (keys ?? Object.keys(scores)).map((k) => scores[k]).filter((v): v is number => typeof v === "number" && v >= 1 && v <= 5);
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
}

// ملخص آراء الزملاء: متوسط كل معيار والمتوسط العام، ومخفي إن قلّ العدد عن الحد
export function peerSummary(list: { scores: unknown; status: string }[]) {
  const done = list.filter((f) => f.status === "SUBMITTED" && f.scores);
  const per: Record<string, number | null> = {};
  for (const k of PEER_KEYS) {
    const vals = done.map((f) => (f.scores as ScoreMap)[k]).filter((v): v is number => typeof v === "number");
    per[k] = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
  }
  const all = Object.values(per).filter((v): v is number => v !== null);
  return {
    asked: list.length, submitted: done.length, pending: list.filter((f) => f.status === "REQUESTED").length,
    hidden: done.length < PEER_MIN_SHOWN,
    per, avg: all.length ? Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 100) / 100 : null,
  };
}

// الفجوة بين تقييم الموظف لنفسه وتقييم مديره: موجبة = يرى نفسه أعلى
export function selfGap(selfAvg: number | null, managerAvg: number | null) {
  if (selfAvg === null || managerAvg === null) return null;
  const gap = Math.round((selfAvg - managerAvg) * 100) / 100;
  return { gap, flag: Math.abs(gap) >= 1 ? (gap > 0 ? "over" : "under") : null } as const;
}

// توزيع الدرجات على شرائح التقدير (لمعايرة التقييمات بين المديرين)
export const BANDS = [
  { key: "top", label: "ممتاز", min: 4.5 },
  { key: "vgood", label: "جيد جداً", min: 3.75 },
  { key: "good", label: "جيد", min: 2.75 },
  { key: "fair", label: "مقبول", min: 1.75 },
  { key: "low", label: "يحتاج إلى تحسين", min: 0 },
] as const;
export function distribution(overalls: number[]) {
  const counts = BANDS.map((b) => ({ ...b, n: 0, pct: 0 }));
  for (const o of overalls) counts.find((b) => o >= b.min)!.n++;
  for (const b of counts) b.pct = overalls.length ? Math.round((b.n / overalls.length) * 100) : 0;
  return counts;
}

// مرحلة الموعد: قبل 3 أيام، يوم الاستحقاق، متأخر (null = لا تنبيه)
export function dueStage(due: Date, today: Date): "soon" | "today" | "late" | null {
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return "late";
  if (days === 0) return "today";
  if (days <= 3) return "soon";
  return null;
}
