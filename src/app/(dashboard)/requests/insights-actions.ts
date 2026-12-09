"use server";

// قائمة الفحص قبل الرفع، وإعداد بدلاء الإجازة
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { canSeeTx } from "@/lib/transactions";
import { CHECKLIST_NOTE } from "@/lib/tx-insights";
import { runHandovers } from "@/lib/tx-handover";
import { riyadhToday } from "@/lib/time";

export async function markChecklist(fd: FormData) {
  const user = await requireSection("requests");
  const tx = await db.transaction.findUnique({ where: { id: String(fd.get("id")) }, include: { participants: { select: { userId: true } } } });
  if (!tx || !canSeeTx(user, tx)) return;
  if (!can(user, "requests", "EDIT") && !tx.participants.some((p) => p.userId === user.id)) return;
  const n = Math.min(50, Math.max(0, Number(fd.get("n")) || 0));
  await db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, note: `${CHECKLIST_NOTE} (${n} بنود من ملاحظات الجهات السابقة)` } });
  revalidatePath(`/requests/all/${tx.id}`);
}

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
