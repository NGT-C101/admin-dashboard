"use server";

// مراجعة الجودة قبل التسليم: يطلبها المسؤول، ويبت فيها مديره المباشر أو صاحب الإدارة الكاملة (غير الطالب)
import { GATE_KEYS, gateLabel } from "@/lib/tx-gate";
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { approversOf, notify } from "@/lib/notifications";
import { canSeeTx, isManagerOf } from "@/lib/transactions";
import { resumeData, stageBlock } from "@/lib/tx-workflow";

const href = (id: string) => `/requests/all/${id}`;
const refresh = (id: string) => {
  revalidatePath(href(id));
  revalidatePath("/requests/all");
  revalidatePath("/requests/today");
};

export async function requestReview(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({
    where: { id: String(fd.get("id")) },
    include: { stage: { select: { kind: true } }, participants: { select: { userId: true } }, reviews: { where: { approved: null }, select: { id: true } } },
  });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة منتهية" };
  if (tx.reviews.length) return { error: "يوجد طلب مراجعة لم يُبت فيه بعد" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  await db.$transaction([
    db.txReview.create({ data: { transactionId: tx.id, requestedById: user.id, note } }),
    db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, note: `طلب مراجعة الجودة قبل التسليم${note ? `\n${note}` : ""}` } }),
  ]);
  const reviewers = (await approversOf(tx.assigneeId ?? user.id, "requests")).filter((id) => id !== user.id);
  await notify({
    to: reviewers, actorId: user.id, kind: "TRANSACTION", href: href(tx.id),
    title: `طلب ${user.name} مراجعة المعاملة ${txNumber(tx.number)} قبل التسليم`, body: note ?? tx.title,
  });
  refresh(tx.id);
  return { success: reviewers.length ? "أُرسل طلب المراجعة" : "سُجّل طلب المراجعة — لا يوجد مراجع محدد، يبت فيه صاحب الإدارة الكاملة" };
}

export async function decideReview(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const r = await db.txReview.findUnique({
    where: { id: String(fd.get("id")) },
    include: { transaction: { include: { participants: { select: { userId: true } } } } },
  });
  if (!r || r.approved !== null) return { error: "الطلب غير موجود أو تم البت فيه" };
  const tx = r.transaction;
  if (!canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (r.requestedById === user.id) return { error: "لا يمكنك مراجعة طلبك بنفسك" };
  if (!can(user, "requests", "MANAGE") && !(await isManagerOf(db, user, tx.assigneeId))) return { error: "المراجعة للمدير المباشر للمسؤول أو لصاحب الإدارة الكاملة" };
  const approve = fd.get("decision") === "approve";
  const note = String(fd.get("decisionNote") ?? "").trim().slice(0, 1000) || null;
  if (!approve && !note) return { error: "يرجى كتابة ملاحظات الإرجاع ليصححها المسؤول" };
  // بوابة الجودة: لا يُعتمد التسليم إلا باستيفاء المعايير الستة
  const checks = GATE_KEYS.filter((k) => fd.get(`c_${k}`) === "on");
  const missing = GATE_KEYS.filter((k) => !checks.includes(k));
  if (approve && missing.length) return { error: `لا يُعتمد التسليم قبل استيفاء كل المعايير — ناقص: ${missing.map(gateLabel).join("، ")}` };
  const score = `${checks.length}/${GATE_KEYS.length}`;

  await db.$transaction([
    db.txReview.update({ where: { id: r.id }, data: { approved: approve, checks, decisionNote: note, reviewerId: user.id, decidedAt: new Date() } }),
    db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: user.id,
        note: approve ? `اعتُمد التسليم من بوابة الجودة ✅ (${score})${note ? `\n${note}` : ""}`
          : `أُرجعت المعاملة من بوابة الجودة للتصحيح (${score}):\n${note}${missing.length ? `\nالمعايير غير المستوفاة: ${missing.map(gateLabel).join("، ")}` : ""}`,
      },
    }),
  ]);

  // عند الاعتماد: الانتقال تلقائياً لأول مرحلة تتطلب المراجعة (مثل: جاهزة للتسليم) إن طُلب ذلك
  let moved: string | null = null;
  if (approve && fd.get("move") === "on") {
    const target = await db.stage.findFirst({ where: { active: true, requireReview: true }, orderBy: { order: "asc" } });
    const fresh = await db.transaction.findUnique({ where: { id: tx.id } });
    if (target && fresh && fresh.stageId !== target.id && fresh.acceptedAt && !(await stageBlock(db, fresh, target))) {
      await db.$transaction([
        db.transaction.update({ where: { id: tx.id }, data: { stageId: target.id, stageChangedAt: new Date(), ...resumeData(fresh)?.data } }),
        db.transactionEvent.create({ data: { transactionId: tx.id, stageId: target.id, userId: user.id, note: "نُقلت بعد اعتماد المراجعة" } }),
      ]);
      moved = target.name;
    }
  }
  await notify({
    to: [r.requestedById, tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: href(tx.id),
    title: approve ? `اعتمد ${user.name} مراجعة المعاملة ${txNumber(tx.number)}${moved ? ` ونُقلت إلى «${moved}»` : ""}` : `أرجع ${user.name} المعاملة ${txNumber(tx.number)} للتصحيح`,
    body: note ?? tx.title,
  });
  refresh(tx.id);
  return { success: approve ? (moved ? `تم الاعتماد ونُقلت إلى «${moved}»` : "تم اعتماد المراجعة") : "أُرجعت للمسؤول مع الملاحظات" };
}
