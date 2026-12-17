"use server";

// اتفاقية مستوى الخدمة: حفظ نسب كل تصنيف (الموعد المستهدف، التصعيد، نسبة الالتزام المستهدفة)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { PCT_LIMITS, TIERS, TIER_LABELS, getSlaPolicy, saveSlaPolicy, type SlaPolicy, type TierRule } from "@/lib/client-sla";

export async function saveSlaPolicyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const cur = await getSlaPolicy(db);
  const next = {} as SlaPolicy;
  for (const t of TIERS) {
    const rule = {} as TierRule;
    for (const k of ["duePct", "escalatePct", "target"] as const) {
      const raw = String(fd.get(`${t}.${k}`) ?? "").trim();
      const n = raw ? Number(raw) : cur[t][k];
      const [lo, hi] = PCT_LIMITS[k];
      if (!Number.isInteger(n) || n < lo || n > hi) return { error: `قيمة غير صالحة لتصنيف «${TIER_LABELS[t]}»: يجب أن تكون بين ${lo} و${hi}` };
      rule[k] = n;
    }
    next[t] = rule;
  }
  if (next.GOLD.duePct > next.SILVER.duePct || next.SILVER.duePct > next.STANDARD.duePct)
    return { error: "يجب ألا تزيد نسبة موعد الذهبي عن الفضي، ولا الفضي عن العادي" };
  await saveSlaPolicy(db, next);
  revalidatePath("/requests/sla");
  return { success: "تم حفظ سياسة مستوى الخدمة — تُطبَّق على المعاملات الجديدة والتصعيد القادم" };
}
