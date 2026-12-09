"use server";

// استبيانات رضا العملاء: إنشاء رابط، تسجيل رد هاتفي، تجديد الرابط، الإلغاء، ومعالجة التقييم المنخفض
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { answerSchema } from "@/lib/survey-form";
import { SURVEY_DAYS, canSendSurvey, newSurveyToken, saveAnswer, surveyNumber } from "@/lib/surveys";
import { DAY_MS } from "@/lib/time";
import { canSeeTx } from "@/lib/transactions";

const expiry = () => new Date(Date.now() + SURVEY_DAYS * DAY_MS);

function reval(id?: string, txId?: string | null, clientId?: string) {
  revalidatePath("/pr/surveys");
  if (id) revalidatePath(`/pr/surveys/${id}`);
  if (txId) revalidatePath(`/requests/all/${txId}`);
  if (clientId) revalidatePath(`/clients/directory/${clientId}`);
}

// إنشاء استبيان: لمعاملة (العميل والموظف من المعاملة) أو لعميل بشكل عام
export async function createSurvey(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canSendSurvey(user)) return { error: "لا تملك صلاحية إرسال الاستبيانات" };
  const txId = String(fd.get("transactionId") ?? "");
  const from = String(fd.get("from") ?? "");
  let data: { clientId: string; companyId: string | null; transactionId: string | null; employeeId: string | null };
  if (txId) {
    const tx = await db.transaction.findUnique({
      where: { id: txId },
      select: { id: true, confidential: true, assigneeId: true, companyId: true, company: { select: { clientId: true } }, participants: { select: { userId: true } }, survey: { select: { id: true } } },
    });
    if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
    if (tx.survey) return { error: "يوجد استبيان لهذه المعاملة مسبقاً" };
    data = { clientId: tx.company.clientId, companyId: tx.companyId, transactionId: tx.id, employeeId: tx.assigneeId };
  } else {
    const clientId = String(fd.get("clientId") ?? "");
    const client = clientId ? await db.client.findUnique({ where: { id: clientId }, select: { id: true, accountManagerId: true } }) : null;
    if (!client) return { error: "يرجى اختيار العميل" };
    data = { clientId: client.id, companyId: null, transactionId: null, employeeId: client.accountManagerId };
  }
  let s;
  try {
    s = await db.survey.create({ data: { ...data, token: newSurveyToken(), expiresAt: expiry(), createdById: user.id } });
  } catch {
    return { error: "يوجد استبيان لهذه المعاملة مسبقاً" };
  }
  reval(s.id, s.transactionId, s.clientId);
  if (from === "tx") return { success: `تم إنشاء رابط الاستبيان ${surveyNumber(s.number)} — أرسله للعميل على واتساب` };
  redirect(`/pr/surveys/${s.id}`);
}

async function loadForEdit(id: string) {
  const user = await requireUser();
  const s = await db.survey.findUnique({ where: { id }, include: { transaction: { select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } } } });
  if (!s) return { error: "الاستبيان غير موجود" } as const;
  if (!canSendSurvey(user) || (s.transaction && !canSeeTx(user, s.transaction))) return { error: "لا تملك صلاحية على هذا الاستبيان" } as const;
  return { user, s } as const;
}

// رد العميل هاتفياً: يسجله الموظف بعد المكالمة
export async function recordPhoneAnswer(_prev: FormState, fd: FormData): Promise<FormState> {
  const r = await loadForEdit(String(fd.get("id") ?? ""));
  if ("error" in r) return { error: r.error };
  const p = answerSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const res = await saveAnswer(r.s.id, p.data, { channel: "PHONE", userId: r.user.id });
  if ("error" in res) return { error: res.error };
  reval(r.s.id, r.s.transactionId, r.s.clientId);
  return { success: res.low ? "تم تسجيل الرد. التقييم منخفض: فُتحت متابعة إجبارية في سجل التواصل" : "تم تسجيل رد العميل" };
}

// تجديد رابط منتهٍ (يبقى نفس الرابط ويُمدد 14 يوماً)
export async function renewSurvey(fd: FormData) {
  const r = await loadForEdit(String(fd.get("id") ?? ""));
  if ("error" in r || r.s.status !== "PENDING") return;
  await db.survey.update({ where: { id: r.s.id }, data: { expiresAt: expiry() } });
  reval(r.s.id, r.s.transactionId, r.s.clientId);
}

export async function cancelSurvey(_prev: FormState, fd: FormData): Promise<FormState> {
  const r = await loadForEdit(String(fd.get("id") ?? ""));
  if ("error" in r) return { error: r.error };
  if (r.s.status !== "PENDING") return { error: "لا يمكن إلغاء استبيان تمت الإجابة عليه" };
  if (r.s.createdById !== r.user.id && !can(r.user, "pr", "MANAGE")) return { error: "الإلغاء لمن أنشأ الاستبيان أو مسؤول العلاقات العامة" };
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "يرجى كتابة سبب الإلغاء" };
  await db.survey.update({ where: { id: r.s.id }, data: { status: "CANCELLED", cancelReason: reason.slice(0, 500) } });
  reval(r.s.id, r.s.transactionId, r.s.clientId);
  return { success: "تم إلغاء الاستبيان" };
}

// معالجة التقييم المنخفض: إلزامية، وتُغلق المتابعة المفتوحة في سجل التواصل
const resolveSchema = z.object({ id: z.string().min(1), resolution: z.string().trim().min(5, "يرجى كتابة ما تم مع العميل").max(2000) });
export async function resolveSurvey(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = resolveSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const s = await db.survey.findUnique({
    where: { id: p.data.id },
    include: { client: { select: { name: true, accountManagerId: true } }, followUp: { select: { id: true, assigneeId: true } } },
  });
  if (!s || !s.low) return { error: "الاستبيان غير موجود" };
  if (s.resolvedAt) return { error: "سُجّلت المعالجة مسبقاً" };
  const allowed = can(user, "pr", "EDIT") || user.id === s.client.accountManagerId || user.id === s.followUp?.assigneeId;
  if (!allowed) return { error: "المعالجة لمسؤول المتابعة أو مدير حساب العميل أو العلاقات العامة" };
  await db.survey.update({ where: { id: s.id }, data: { resolvedAt: new Date(), resolvedById: user.id, resolution: p.data.resolution } });
  if (s.followUp) await db.interaction.update({ where: { id: s.followUp.id }, data: { followUpDone: true } });
  await notify({
    to: [s.employeeId, s.createdById], actorId: user.id, kind: "PR", href: `/pr/surveys/${s.id}`,
    title: `عولجت ملاحظة العميل ${s.client.name} (${surveyNumber(s.number)})`, body: p.data.resolution,
  });
  reval(s.id, s.transactionId, s.clientId);
  revalidatePath("/clients/communications");
  return { success: "تم تسجيل المعالجة وإغلاق المتابعة" };
}
