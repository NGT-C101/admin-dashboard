"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import type { FormState } from "@/lib/forms";
import { setHourlyRate } from "@/lib/tx-fingerprint";

// سعر الساعة الموحّد للمكتب (لحساب تكلفة وقت الفريق في البصمة المالية) — للإدارة الكاملة فقط
export async function saveHourlyRate(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const n = Number(String(fd.get("rate") ?? "").trim());
  if (!Number.isFinite(n) || n < 0 || n > 10000) return { error: "أدخل سعراً صحيحاً بين 0 و10000 ريال" };
  await setHourlyRate(n);
  revalidatePath("/requests/profitability");
  return { success: "حُفظ سعر الساعة" };
}
