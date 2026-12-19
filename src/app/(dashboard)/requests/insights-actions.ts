"use server";

// إعداد بدلاء الإجازة
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { runHandovers } from "@/lib/tx-handover";
import { riyadhToday } from "@/lib/time";

// البديل لكل موظف (صاحب الإدارة الكاملة)، ثم تطبيق فوري على الإجازات الجارية
export async function saveBackups(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const users = await db.user.findMany({ where: { active: true }, select: { id: true, txBackupId: true } });
  const ids = new Set(users.map((u) => u.id));
  let changed = 0;
  for (const u of users) {
    if (!fd.has(`b_${u.id}`)) continue;
    const v = String(fd.get(`b_${u.id}`) ?? "");
    const next = v && ids.has(v) && v !== u.id ? v : null;
    if (next !== u.txBackupId) { await db.user.update({ where: { id: u.id }, data: { txBackupId: next } }); changed++; }
  }
  const moved = await runHandovers(db, riyadhToday());
  revalidatePath("/requests/backups");
  return { success: `حُفظ${changed ? ` (${changed} تعديل)` : ""}${moved ? ` — وطُبّق على الإجازات الجارية: ${moved} معاملة` : ""}` };
}
