"use server";

// إجابة العميل على استبيان الرضا من الرابط العام (بدون تسجيل دخول)
import { db } from "@/lib/db";
import { firstError } from "@/lib/forms";
import { answerSchema } from "@/lib/survey-form";
import { saveAnswer } from "@/lib/surveys";

export type PublicSurveyState = { error?: string; done?: boolean } | undefined;

export async function submitSurvey(_prev: PublicSurveyState, fd: FormData): Promise<PublicSurveyState> {
  const token = String(fd.get("token") ?? "");
  if (!/^[a-f0-9]{32}$/.test(token)) return { error: "رابط غير صالح" };
  const p = answerSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const s = await db.survey.findUnique({ where: { token }, select: { id: true } });
  if (!s) return { error: "رابط غير صالح" };
  const r = await saveAnswer(s.id, p.data, { channel: "LINK" });
  if ("error" in r) return { error: r.error };
  return { done: true };
}
