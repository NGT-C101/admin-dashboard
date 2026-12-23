import "server-only";
// موافقة شخصين قبل الحذف المهم: مستندات (غير مستند رفعته بنفسك اليوم)، المصروفات، القيود اليدوية.
// من يطلب الحذف لا يعتمده بنفسه — يعتمده شخص آخر لديه الصلاحية نفسها. لو لا يوجد غيره يُحذف مباشرة.
import type { PermLevel } from "@prisma/client";
import { can, type CurrentUser } from "./auth";
import { db } from "./db";
import { formatSAR } from "./format";
import { jvNumber } from "./ledger";
import { notify, sectionUsers } from "./notifications";
import { lockError } from "./period-lock";
import { deleteStoredFile } from "./storage";

export type DelKind = "document" | "expense" | "journal";
export const DEL_KIND_LABELS: Record<DelKind, string> = { document: "مستند", expense: "مصروف", journal: "قيد يومية يدوي" };
export const OWN_UPLOAD_GRACE_MS = 24 * 3600_000; // مستند رفعته بنفسك خلال 24 ساعة: يُحذف مباشرة

const parsePerm = (p: string) => { const [s, l] = p.split(":"); return { section: s, level: (l || "MANAGE") as PermLevel }; };
export const canApprovePerm = (user: CurrentUser, perm: string) => { const { section, level } = parsePerm(perm); return can(user, section, level); };

// من يحق له الاعتماد غير الطالب
async function approversFor(perm: string, exceptId: string) {
  const { section, level } = parsePerm(perm);
  return (await sectionUsers(section, level)).filter((id) => id !== exceptId);
}

/** طلب حذف: يُنشأ الطلب ويُبلَّغ المعتمدون. يرجع "direct" لو لا يوجد معتمد آخر (فينفّذ المستدعي الحذف فوراً) */
export async function requestDeletion(user: CurrentUser, d: { kind: DelKind; recordId: string; label: string; href: string; perm: string }) {
  const approvers = await approversFor(d.perm, user.id);
  if (!approvers.length) return "direct" as const;
  const dup = await db.deletionRequest.findFirst({ where: { kind: d.kind, recordId: d.recordId, status: "PENDING" } });
  if (dup) return "pending" as const;
  await db.deletionRequest.create({ data: { ...d, requestedById: user.id, requestedBy: user.name } });
  await notify({ to: approvers, actorId: user.id, kind: "SECURITY", href: "/approvals/deletions", title: `طلب حذف ${DEL_KIND_LABELS[d.kind]} بانتظار موافقتك`, body: "الحذف المهم يحتاج موافقة شخص ثانٍ." });
  return "requested" as const;
}

export async function pendingDeletionIds(kind: DelKind, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await db.deletionRequest.findMany({ where: { kind, recordId: { in: ids }, status: "PENDING" }, select: { recordId: true } });
  return new Set(rows.map((r) => r.recordId));
}

// ===== التنفيذ الفعلي (بعد الموافقة أو عند عدم وجود معتمد آخر) =====
export async function executeDeletion(kind: DelKind, id: string): Promise<string | null> {
  if (kind === "document") {
    const doc = await db.document.findUnique({ where: { id }, include: { _count: { select: { deliveries: true } } } });
    if (!doc) return "المستند غير موجود (ربما حُذف)";
    if (doc._count.deliveries > 0) return "مستند سُلِّم للعميل لا يُحذف";
    await db.document.delete({ where: { id } });
    await deleteStoredFile(doc.storageKey);
    return null;
  }
  if (kind === "expense") {
    const e = await db.expense.findUnique({ where: { id }, include: { receipts: { select: { storageKey: true } }, pettySpend: { select: { id: true } }, bill: { select: { id: true } } } });
    if (!e) return "المصروف غير موجود (ربما حُذف)";
    if (e.pettySpend || e.bill) return "مصروف مرتبط بالعهدة أو بفاتورة مورد";
    const locked = await lockError(e.date);
    if (locked) return locked;
    await db.expense.delete({ where: { id } });
    await Promise.all(e.receipts.map((r) => deleteStoredFile(r.storageKey).catch(() => {})));
    return null;
  }
  const e = await db.journalEntry.findFirst({ where: { id, source: "MANUAL" }, select: { id: true, date: true } });
  if (!e) return "القيد غير موجود (ربما حُذف)";
  const locked = await lockError(e.date);
  if (locked) return locked;
  await db.journalEntry.delete({ where: { id } });
  return null;
}

// وصف مختصر للطلب
export async function expenseLabel(id: string) {
  const e = await db.expense.findUnique({ where: { id }, select: { description: true, amount: true } });
  return e ? `${e.description ?? "مصروف"} — ${formatSAR(e.amount)}` : "مصروف";
}
export async function journalLabel(id: string) {
  const e = await db.journalEntry.findUnique({ where: { id }, select: { number: true, memo: true } });
  return e ? `${jvNumber(e.number)}${e.memo ? ` — ${e.memo}` : ""}` : "قيد";
}
