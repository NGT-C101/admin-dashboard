"use server";

import type { RiskCategory, RiskResponse, RiskStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type CurrentUser, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { canOpenRisk, canSeeRisks, execUsers, riskSignals } from "@/lib/risk-server";
import { RISK_CATEGORY_LABELS, RISK_RESPONSE_LABELS, nextReviewDate, riskLevel, riskNumber, riskScore, validScale } from "@/lib/risks";
import { parseDateKey, riyadhToday } from "@/lib/time";

const BASE = "/executive/risks";
const refresh = (id?: string) => {
  revalidatePath(BASE);
  if (id) revalidatePath(`${BASE}/${id}`);
  revalidatePath("/me");
  revalidatePath("/executive");
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const num = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v === "" ? null : Number(v); };

async function requireExec() {
  const user = await requireUser();
  if (!(await canSeeRisks(user))) redirect("/");
  return user;
}

async function loadFor(user: CurrentUser, id: string) {
  const r = await db.risk.findUnique({ where: { id }, include: { actions: { select: { assigneeId: true } } } });
  if (!r || !(await canOpenRisk(user, r))) return null;
  return r;
}

// تنبيه الإدارة عند خطر حرج (جديد أو ارتفع إلى حرج)
async function alertCritical(actorId: string, r: { id: string; number: number; title: string }) {
  const to = (await execUsers()).filter((u) => u !== actorId);
  if (to.length) await notify({ to, actorId, kind: "MANAGEMENT", href: `${BASE}/${r.id}`, title: `خطر حرج في السجل: ${riskNumber(r.number)} «${r.title}»` });
}

function riskData(fd: FormData) {
  const title = str(fd, "title", 150);
  if (!title || title.length < 4) return { error: "اكتب عنوان الخطر" };
  const category = String(fd.get("category") ?? "") as RiskCategory;
  if (!RISK_CATEGORY_LABELS[category]) return { error: "اختر التصنيف" };
  const likelihood = num(fd, "likelihood"), impact = num(fd, "impact");
  if (!validScale(likelihood) || !validScale(impact)) return { error: "الاحتمال والأثر من 1 إلى 5" };
  const tl = num(fd, "targetLikelihood"), ti = num(fd, "targetImpact");
  if ((tl !== null && !validScale(tl)) || (ti !== null && !validScale(ti))) return { error: "المستهدف من 1 إلى 5" };
  if ((tl === null) !== (ti === null)) return { error: "حدد احتمال وأثر المستهدف معاً" };
  if (tl !== null && ti !== null && riskScore(tl, ti) > riskScore(likelihood, impact)) return { error: "المستهدف بعد المعالجة لا يكون أعلى من الحالي" };
  const response = String(fd.get("response") ?? "REDUCE") as RiskResponse;
  if (!RISK_RESPONSE_LABELS[response]) return { error: "اختر أسلوب المعالجة" };
  const reviewEveryDays = num(fd, "reviewEveryDays") ?? 90;
  if (!Number.isInteger(reviewEveryDays) || reviewEveryDays < 7 || reviewEveryDays > 365) return { error: "دورة المراجعة من 7 إلى 365 يوماً" };
  return {
    data: {
      title, category, likelihood, impact, targetLikelihood: tl, targetImpact: ti, response, reviewEveryDays,
      description: str(fd, "description", 2000), cause: str(fd, "cause", 500), ownerId: str(fd, "ownerId", 40),
    },
  };
}

async function validOwner(id: string | null) {
  return !id || !!(await db.user.findFirst({ where: { id, active: true }, select: { id: true } }));
}

export async function createRisk(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireExec();
  const v = riskData(fd);
  if ("error" in v) return { error: v.error };
  if (!(await validOwner(v.data.ownerId))) return { error: "المسؤول غير موجود" };
  const signalKey = str(fd, "signalKey", 200);
  if (signalKey && (await db.risk.findUnique({ where: { signalKey }, select: { id: true } }))) return { error: "أُضيف هذا الخطر المقترح من قبل" };
  const today = riyadhToday();
  const r = await db.risk.create({
    data: {
      ...v.data, signalKey, createdById: user.id, nextReviewAt: nextReviewDate(today, v.data.reviewEveryDays), lastReviewedAt: new Date(),
      reviews: { create: { likelihood: v.data.likelihood, impact: v.data.impact, note: "التقييم الأولي", createdById: user.id } },
    },
  });
  if (r.ownerId && r.ownerId !== user.id) await notify({ to: [r.ownerId], actorId: user.id, kind: "MANAGEMENT", href: `${BASE}/${r.id}`, title: `أصبحت مسؤولاً عن الخطر ${riskNumber(r.number)} «${r.title}»` });
  if (riskLevel(riskScore(r.likelihood, r.impact)) === "critical") await alertCritical(user.id, r);
  refresh();
  redirect(`${BASE}/${r.id}`);
}

export async function updateRisk(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireExec();
  const cur = await db.risk.findUnique({ where: { id: String(fd.get("id")) } });
  if (!cur) return { error: "الخطر غير موجود" };
  const v = riskData(fd);
  if ("error" in v) return { error: v.error };
  if (!(await validOwner(v.data.ownerId))) return { error: "المسؤول غير موجود" };
  // تغيير الدرجة الحالية يُسجَّل مراجعةً حتى يبقى الاتجاه صحيحاً
  const rescored = v.data.likelihood !== cur.likelihood || v.data.impact !== cur.impact;
  const r = await db.risk.update({
    where: { id: cur.id },
    data: { ...v.data, ...(rescored ? { reviews: { create: { likelihood: v.data.likelihood, impact: v.data.impact, note: "تعديل التقييم", createdById: user.id } } } : {}) },
  });
  if (r.ownerId && r.ownerId !== cur.ownerId && r.ownerId !== user.id) await notify({ to: [r.ownerId], actorId: user.id, kind: "MANAGEMENT", href: `${BASE}/${r.id}`, title: `أصبحت مسؤولاً عن الخطر ${riskNumber(r.number)} «${r.title}»` });
  if (rescored && riskLevel(riskScore(r.likelihood, r.impact)) === "critical" && riskLevel(riskScore(cur.likelihood, cur.impact)) !== "critical") await alertCritical(user.id, r);
  refresh(r.id);
  return { success: "تم الحفظ" };
}

// المراجعة الدورية: تقييم جديد + ملاحظة + حالة، وتحديد الموعد التالي — للإدارة ولمسؤول الخطر
export async function reviewRisk(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await loadFor(user, String(fd.get("id")));
  if (!r || (r.ownerId !== user.id && !(await canSeeRisks(user)))) return { error: "غير مصرح" };
  if (r.status === "CLOSED") return { error: "الخطر مُغلق" };
  const likelihood = num(fd, "likelihood"), impact = num(fd, "impact");
  if (!validScale(likelihood) || !validScale(impact)) return { error: "الاحتمال والأثر من 1 إلى 5" };
  const note = str(fd, "note", 1000);
  if (!note || note.length < 5) return { error: "اكتب ملاحظة المراجعة (ما الذي تغيّر؟)" };
  const status = String(fd.get("status") ?? r.status) as RiskStatus;
  if (!["OPEN", "MITIGATING", "ACCEPTED"].includes(status)) return { error: "الحالة غير صحيحة" };
  await db.risk.update({
    where: { id: r.id },
    data: { likelihood, impact, status, lastReviewedAt: new Date(), nextReviewAt: nextReviewDate(riyadhToday(), r.reviewEveryDays), reviews: { create: { likelihood, impact, note, createdById: user.id } } },
  });
  if (riskLevel(riskScore(likelihood, impact)) === "critical" && riskLevel(riskScore(r.likelihood, r.impact)) !== "critical") await alertCritical(user.id, r);
  refresh(r.id);
  return { success: "سُجّلت المراجعة" };
}

export async function addRiskAction(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await loadFor(user, String(fd.get("riskId")));
  if (!r || (r.ownerId !== user.id && !(await canSeeRisks(user)))) return { error: "غير مصرح" };
  const title = str(fd, "title", 200);
  if (!title || title.length < 3) return { error: "اكتب الإجراء" };
  const assigneeId = str(fd, "assigneeId", 40);
  if (!(await validOwner(assigneeId))) return { error: "المكلّف غير موجود" };
  const due = String(fd.get("dueAt") ?? "");
  const dueAt = /^\d{4}-\d{2}-\d{2}$/.test(due) ? parseDateKey(due) : null;
  await db.$transaction([
    db.riskAction.create({ data: { riskId: r.id, title, assigneeId, dueAt } }),
    ...(r.status === "OPEN" ? [db.risk.update({ where: { id: r.id }, data: { status: "MITIGATING" } })] : []),
  ]);
  if (assigneeId && assigneeId !== user.id) await notify({ to: [assigneeId], actorId: user.id, kind: "MANAGEMENT", href: `${BASE}/${r.id}`, title: `إجراء مطلوب منك لمعالجة الخطر ${riskNumber(r.number)}: ${title}` });
  refresh(r.id);
  return { success: "أُضيف الإجراء" };
}

export async function toggleRiskAction(fd: FormData) {
  const user = await requireUser();
  const a = await db.riskAction.findUnique({ where: { id: String(fd.get("id")) }, include: { risk: { select: { id: true, ownerId: true, number: true, title: true } } } });
  if (!a) return;
  if (a.assigneeId !== user.id && a.risk.ownerId !== user.id && !(await canSeeRisks(user))) return;
  await db.riskAction.update({ where: { id: a.id }, data: { doneAt: a.doneAt ? null : new Date() } });
  if (!a.doneAt && a.risk.ownerId && a.risk.ownerId !== user.id)
    await notify({ to: [a.risk.ownerId], actorId: user.id, kind: "MANAGEMENT", href: `${BASE}/${a.risk.id}`, title: `أُنجز إجراء في الخطر ${riskNumber(a.risk.number)}: ${a.title}` });
  refresh(a.risk.id);
}

export async function closeRisk(_p: FormState, fd: FormData): Promise<FormState> {
  await requireExec();
  const id = String(fd.get("id"));
  if (fd.get("op") === "reopen") {
    await db.risk.update({ where: { id }, data: { status: "OPEN", closedAt: null, closeNote: null, nextReviewAt: riyadhToday() } });
    refresh(id);
    return { success: "أُعيد فتح الخطر" };
  }
  const closeNote = str(fd, "closeNote", 500);
  if (!closeNote) return { error: "اكتب سبب الإغلاق" };
  await db.risk.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date(), closeNote } });
  refresh(id);
  return { success: "أُغلق الخطر" };
}

export async function deleteRisk(fd: FormData) {
  const user = await requireUser();
  if (!user.isAdmin) return;
  await db.risk.delete({ where: { id: String(fd.get("id")) } }).catch(() => null);
  refresh();
  redirect(BASE);
}

// إضافة خطر مقترح من بيانات المنصة كما هو (يمكن تعديله بعدها)
export async function addSignalRisk(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireExec();
  const key = String(fd.get("key") ?? "");
  const s = (await riskSignals(riyadhToday())).find((x) => x.key === key);
  if (!s) return { error: "لم يعد هذا المؤشر قائماً أو أُضيف من قبل" };
  const today = riyadhToday();
  const r = await db.risk.create({
    data: {
      title: s.title, cause: s.cause, category: s.category, likelihood: s.likelihood, impact: s.impact, signalKey: s.key, createdById: user.id,
      nextReviewAt: nextReviewDate(today, 30), reviewEveryDays: 30, lastReviewedAt: new Date(),
      reviews: { create: { likelihood: s.likelihood, impact: s.impact, note: "أُضيف من المؤشرات المقترحة", createdById: user.id } },
    },
  });
  if (riskLevel(riskScore(r.likelihood, r.impact)) === "critical") await alertCritical(user.id, r);
  refresh();
  redirect(`${BASE}/${r.id}`);
}
