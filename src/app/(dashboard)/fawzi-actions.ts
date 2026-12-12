"use server";

// «اسأل فوزي» العام: تقييم الرد، وإضافة الرد كتعليق داخلي على المعاملة المفتوحة (المحادثة نفسها في /api/fawzi)
import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { canSeeTx, isParticipant } from "@/lib/transactions";

/** تقييم رد فوزي: 1 مفيد، -1 غير مفيد، 0 إلغاء — للمستخدم صاحب الطلب فقط */
export async function rateFawzi(logId: string, rating: number): Promise<{ ok?: boolean }> {
  const user = await requireUser();
  const v = rating === 1 || rating === -1 ? rating : null;
  const r = await db.txAiLog.updateMany({ where: { id: String(logId), userId: user.id }, data: { rating: v } });
  return { ok: r.count === 1 };
}

const MAX_NOTE = 4000;

/** إضافة نص (من رد فوزي بعد مراجعته) كتعليق داخلي على المعاملة — لا يراه العميل */
export async function addFawziNote(txId: string, body: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  if (!can(user, "requests", "VIEW")) return { error: "ليست لديك صلاحية على المعاملات" };
  const note = String(body ?? "").trim();
  if (!note) return { error: "النص فارغ" };
  if (note.length > MAX_NOTE) return { error: `النص أطول من ${MAX_NOTE} حرف` };
  const tx = await db.transaction.findUnique({ where: { id: String(txId) }, include: { participants: { select: { userId: true } } } });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (!can(user, "requests", "EDIT") && !isParticipant(user.id, tx)) return { error: "ليست لديك صلاحية التعليق على هذه المعاملة" };
  await db.transactionEvent.create({ data: { transactionId: tx.id, note: `${note}\n\n(أُعدّ بمساعدة فوزي)`, userId: user.id } });
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: `/requests/all/${tx.id}`,
    title: `تعليق جديد من ${user.name} على المعاملة ${txNumber(tx.number)}`, body: note,
  });
  revalidatePath(`/requests/all/${tx.id}`);
  return { success: "أُضيف كتعليق داخلي على المعاملة" };
}
