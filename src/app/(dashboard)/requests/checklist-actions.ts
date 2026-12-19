"use server";

// قائمة الفحص قبل التقديم: ضبط بنود الخدمة (للإدارة) وتأشيرها في المعاملة (للمسؤول والمشاركين)
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { CHECK_MAX_ITEMS, CHECK_MAX_LEN, extraNotes, missingChecks, normItem, parseChecklist, readChecks, toggleCheck } from "@/lib/service-checklist";
import { canSeeTx } from "@/lib/transactions";
import { govChecklist } from "@/lib/tx-insights";

export async function saveServiceChecklist(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const items = parseChecklist(String(fd.get("items") ?? ""));
  const s = await db.serviceType.findUnique({ where: { id }, select: { id: true } });
  if (!s) return { error: "الخدمة غير موجودة" };
  await db.serviceType.update({ where: { id }, data: { checklist: items } });
  revalidatePath(`/requests/library/${id}`);
  return { success: items.length ? `حُفظت القائمة (${items.length} بند)` : "أُفرغت القائمة" };
}

// ترقية ملاحظة متكررة من الجهة إلى بند ثابت في القائمة
export async function promoteNote(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, CHECK_MAX_LEN);
  const s = await db.serviceType.findUnique({ where: { id }, select: { checklist: true } });
  if (!s || !reason || s.checklist.length >= CHECK_MAX_ITEMS) return;
  if (s.checklist.some((x) => normItem(x) === normItem(reason))) return;
  await db.serviceType.update({ where: { id }, data: { checklist: [...s.checklist, reason] } });
  revalidatePath(`/requests/library/${id}`);
}

// تأشير بند في المعاملة أو إلغاؤه — البند لازم يكون من قائمة الخدمة أو من الملاحظات المتكررة لها
export async function toggleTxCheck(fd: FormData) {
  const user = await requireSection("requests");
  const tx = await db.transaction.findUnique({
    where: { id: String(fd.get("id") ?? "") },
    select: { id: true, assigneeId: true, confidential: true, checks: true, serviceTypeId: true, stage: { select: { kind: true } }, participants: { select: { userId: true } }, serviceType: { select: { checklist: true } } },
  });
  if (!tx || !canSeeTx(user, tx) || tx.stage.kind !== "OPEN" || !tx.serviceTypeId) return;
  if (!can(user, "requests", "EDIT") && !tx.participants.some((p) => p.userId === user.id)) return;
  const item = String(fd.get("item") ?? "").trim();
  const curated = tx.serviceType?.checklist ?? [];
  const allowed = [...curated, ...extraNotes(curated, await govChecklist(db, tx.serviceTypeId, tx.id)).map((x) => x.reason)];
  if (!allowed.some((x) => normItem(x) === normItem(item))) return;
  const before = missingChecks(curated, readChecks(tx.checks)).length;
  const checks = toggleCheck(readChecks(tx.checks), item, user.name, new Date());
  const after = missingChecks(curated, checks).length;
  await db.transaction.update({ where: { id: tx.id }, data: { checks } });
  if (curated.length && before > 0 && after === 0) {
    await db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, note: `اكتملت قائمة الفحص قبل التقديم (${curated.length} بنود)` } });
  }
  revalidatePath(`/requests/all/${tx.id}`);
}
