// توزيع تكاليف المراكز المشتركة (إيجار، أنظمة…) على المراكز المستفيدة — منطق صرف بلا قاعدة بيانات
export type AllocInput = { id: string; shared: boolean; total: number; weight: number };

/**
 * يوزّع مجموع المراكز المشتركة على غير المشتركة بنسبة الوزن (عدد موظفي الإدارة المرتبطة)،
 * وبالتساوي إن لم يكن لأي مركز وزن. يُرجع لكل مركز: ما يُضاف له (موجب) أو يُخصم منه (سالب للمشترك).
 * يعمل بالهللات ويضع فرق التقريب على أكبر مستفيد، فيبقى المجموع الكلي ثابتاً.
 */
export function allocateShared(rows: AllocInput[]): Map<string, number> {
  const out = new Map<string, number>(rows.map((r) => [r.id, 0]));
  const pool = rows.filter((r) => r.shared).reduce((s, r) => s + Math.round(r.total * 100), 0);
  const targets = rows.filter((r) => !r.shared);
  if (!pool || !targets.length) return out;
  const wsum = targets.reduce((s, r) => s + Math.max(0, r.weight), 0);
  const w = (r: AllocInput) => (wsum > 0 ? Math.max(0, r.weight) / wsum : 1 / targets.length);
  let given = 0, top = targets[0];
  for (const r of targets) {
    const c = Math.floor(pool * w(r));
    out.set(r.id, c);
    given += c;
    if (w(r) > w(top)) top = r;
  }
  out.set(top.id, out.get(top.id)! + (pool - given));
  for (const r of rows) if (r.shared) out.set(r.id, -Math.round(r.total * 100));
  for (const [k, v] of out) out.set(k, v / 100);
  return out;
}

/** نسبة استهلاك الموازنة ومستوى التنبيه */
export function budgetUse(spent: number, budget: number | null) {
  if (!budget || budget <= 0) return { pct: null as number | null, level: "none" as const };
  const pct = Math.round((spent / budget) * 100);
  return { pct, level: pct >= 100 ? ("over" as const) : pct >= 80 ? ("warn" as const) : ("ok" as const) };
}

export const monthsIn = (start: Date, end: Date) =>
  (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
