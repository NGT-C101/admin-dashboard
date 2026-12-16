"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { ASSIGN_KEY, type AssignSettings } from "@/lib/assign";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";

// إعدادات التوزيع التلقائي للمعاملات (مدير المعاملات)
export async function saveAssignSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const maxOpen = Number(String(fd.get("maxOpen") ?? "0").trim() || 0);
  if (!Number.isInteger(maxOpen) || maxOpen < 0 || maxOpen > 200) return { error: "الحد الأعلى عدد صحيح من 0 إلى 200" };
  const s: AssignSettings = { mode: fd.get("mode") === "load" ? "load" : "skill", skipOnLeave: fd.get("skipOnLeave") === "on", skipAbsent: fd.get("skipAbsent") === "on", maxOpen };
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: ASSIGN_KEY }, update: { value }, create: { key: ASSIGN_KEY, value } });
  revalidatePath("/requests/auto-assign");
  return { success: "حُفظت إعدادات التوزيع" };
}
