"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canSeeExecutive } from "@/lib/executive";
import { parseSettings } from "@/lib/forecast";
import { saveForecastSettings, saveForecastSnapshot } from "@/lib/forecast-server";
import type { FormState } from "@/lib/forms";
import { riyadhToday } from "@/lib/time";

const BASE = "/executive/forecast";
async function requireExec() {
  const user = await requireUser();
  if (!(await canSeeExecutive(user))) redirect("/");
  return user;
}

// افتراضات التوقع: نافذة المتوسط، نسبة التجديد (تلقائية من التاريخ أو يدوية)، الموسمية
export async function saveSettings(_p: FormState, fd: FormData): Promise<FormState> {
  await requireExec();
  const raw = String(fd.get("renewalRate") ?? "").trim();
  const pct = raw === "" ? null : Number(raw);
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) return { error: "نسبة التجديد بين 0 و100" };
  const s = parseSettings(JSON.stringify({ runRateMonths: Number(fd.get("runRateMonths")), renewalRate: pct === null ? null : pct / 100, seasonality: fd.get("seasonality") === "on" }));
  await saveForecastSettings(s);
  revalidatePath(BASE);
  return { success: "تم حفظ الافتراضات وإعادة حساب التوقع" };
}

// حفظ لقطة الآن (تُحفظ تلقائياً أول كل شهر) — للمقارنة لاحقاً مع الفعلي
export async function takeSnapshot(_p: FormState, _fd: FormData): Promise<FormState> {
  await requireExec();
  await saveForecastSnapshot(riyadhToday());
  revalidatePath(BASE);
  return { success: "تم حفظ لقطة التوقع للشهر الحالي والشهرين التاليين" };
}
