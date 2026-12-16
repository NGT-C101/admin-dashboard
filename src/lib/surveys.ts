// استبيانات رضا العملاء (العلاقات العامة): الترقيم، التسميات، المؤشرات (CSAT / NPS)، رسالة واتساب،
// وتسجيل الإجابة مع معالجة التقييم المنخفض (تنبيه + متابعة إجبارية في سجل التواصل)
import "server-only";
import { randomBytes } from "node:crypto";
import type { SurveyStatus } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { BRAND } from "./brand";
import { whatsappLink } from "./clients";
import { db } from "./db";
import { txNumber } from "./format";
import { notify, sectionUsers } from "./notifications";
import { DAY_MS, riyadhToday } from "./time";

export const SURVEY_DAYS = 14; // صلاحية الرابط
export const LOW_SCORE = 2; // الرضا العام 2 أو أقل = تقييم منخفض

export const surveyNumber = (n: number) => `SRV-${String(n).padStart(4, "0")}`;
export const newSurveyToken = () => randomBytes(16).toString("hex");

export type SurveyView = SurveyStatus | "EXPIRED";
export function surveyView(s: { status: SurveyStatus; expiresAt: Date }, now = new Date()): SurveyView {
  return s.status === "PENDING" && s.expiresAt < now ? "EXPIRED" : s.status;
}
export const SURVEY_VIEW_LABELS: Record<SurveyView, string> = {
  PENDING: "بانتظار رد العميل", ANSWERED: "تمت الإجابة", CANCELLED: "ملغى", EXPIRED: "انتهت صلاحية الرابط",
};
export const SURVEY_VIEW_STYLES: Record<SurveyView, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  ANSWERED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  EXPIRED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const CHANNEL_LABELS = { LINK: "أجاب العميل عبر الرابط", PHONE: "سُجّل هاتفياً" } as const;

export { NPS_QUESTION, QUESTIONS, SCORE_TEXT, type ScoreKey } from "./survey-labels";

export const scoreColor = (n: number | null | undefined) =>
  n == null ? "#a49a8f" : n >= 4.5 ? "#059669" : n >= 3.5 ? "#0284c7" : n >= 2.5 ? "#d97706" : "#dc2626";

// مؤشرات مجمّعة: متوسط الرضا (من 5)، نسبة الراضين (4–5)، وصافي نقاط الترويج NPS (من −100 إلى 100)
export function surveyStats(rows: { overall: number | null; nps: number | null }[]) {
  const o = rows.map((r) => r.overall).filter((x): x is number => x != null);
  const n = rows.map((r) => r.nps).filter((x): x is number => x != null);
  const promoters = n.filter((x) => x >= 9).length;
  const detractors = n.filter((x) => x <= 6).length;
  return {
    count: o.length,
    avg: o.length ? Math.round((o.reduce((a, b) => a + b, 0) / o.length) * 10) / 10 : null,
    csat: o.length ? Math.round((o.filter((x) => x >= 4).length / o.length) * 100) : null,
    nps: n.length ? Math.round(((promoters - detractors) / n.length) * 100) : null,
    npsCount: n.length, promoters, detractors, passives: n.length - promoters - detractors,
  };
}

// من يرسل الاستبيان ويسجل الرد الهاتفي: من يعدّل المعاملات أو العلاقات العامة
export const canSendSurvey = (user: CurrentUser) => can(user, "requests", "EDIT") || can(user, "pr", "EDIT");

export async function surveyUrl(token: string) {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/survey/${token}`;
}

// رسالة واتساب جاهزة بالفصحى مع رابط الاستبيان
export function surveyWhatsapp(phone: string | null | undefined, d: { clientName: string; url: string; txTitle?: string | null; txNo?: number | null }) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const lines = [
    "السلام عليكم ورحمة الله وبركاته،",
    `عميلنا العزيز ${d.clientName}،`,
    d.txTitle
      ? `شكراً لثقتكم بنا في إنجاز معاملة «${d.txTitle}»${d.txNo ? ` رقم ${txNumber(d.txNo)}` : ""}.`
      : `شكراً لثقتكم بـ ${BRAND.company}.`,
    "يسعدنا معرفة رأيكم في الخدمة عبر استبيان قصير لا يستغرق دقيقة:",
    d.url,
    "",
    `مع تحيات فريق ${BRAND.company}`,
  ];
  return `${base}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export type Answer = {
  overall: number; speed: number | null; communication: number | null; quality: number | null;
  nps: number | null; comment: string | null; wantsContact: boolean;
};

// حفظ الإجابة (من الرابط العام أو هاتفياً) + التقييم المنخفض: تنبيه + متابعة إجبارية في سجل التواصل
export async function saveAnswer(surveyId: string, a: Answer, by: { channel: "LINK" | "PHONE"; userId?: string | null }) {
  const s = await db.survey.findUnique({
    where: { id: surveyId },
    include: { client: { select: { id: true, name: true, accountManagerId: true } }, transaction: { select: { title: true, number: true } } },
  });
  if (!s || s.status !== "PENDING") return { error: "هذا الاستبيان غير متاح للإجابة" } as const;
  if (by.channel === "LINK" && s.expiresAt < new Date()) return { error: "انتهت صلاحية رابط الاستبيان" } as const;
  const low = a.overall <= LOW_SCORE;
  // claim: لا تُسجّل إجابتان لنفس الاستبيان
  const claimed = await db.survey.updateMany({
    where: { id: s.id, status: "PENDING" },
    data: { ...a, status: "ANSWERED", channel: by.channel, answeredAt: new Date(), recordedById: by.userId ?? null, low },
  });
  if (!claimed.count) return { error: "تمت الإجابة على هذا الاستبيان مسبقاً" } as const;

  const no = surveyNumber(s.number);
  const about = s.transaction ? `معاملة «${s.transaction.title}» ${txNumber(s.transaction.number)}` : "الخدمة بشكل عام";
  const href = `/pr/surveys/${s.id}`;
  const manager = s.client.accountManagerId;
  let lowComplaint: { id: string; number: number } | null = null;
  if (low) {
    // المتابعة تُسند لمدير حساب العميل، وإلا لمن أنشأ الاستبيان — موعدها صباح اليوم التالي
    const assigneeId = manager ?? s.createdById;
    const tomorrow = new Date(riyadhToday().getTime() + DAY_MS + 7 * 3600_000); // 10:00 بتوقيت الرياض
    const f = await db.interaction.create({
      data: {
        clientId: s.clientId, companyId: s.companyId, type: "CALL", createdById: by.userId ?? s.createdById,
        summary: `تقييم منخفض (${a.overall} من 5) في استبيان الرضا ${no} عن ${about}${a.comment ? `\nملاحظة العميل: ${a.comment}` : ""}`,
        followUpAt: tomorrow, assigneeId, followUpNote: "التواصل مع العميل لمعالجة الملاحظة، ثم تسجيل المعالجة في صفحة الاستبيان",
      },
    });
    await db.survey.update({ where: { id: s.id }, data: { followUpId: f.id } });
    // التقييم المنخفض يفتح شكوى مرتبطة بالمعاملة، فتدخل في مؤشر صحة العلاقة (معرّض للفقد) حتى تُحل
    const complaint = await db.clientComplaint.create({
      data: {
        clientId: s.clientId, companyId: s.companyId, transactionId: s.transactionId, channel: "استبيان الرضا",
        subject: `تقييم منخفض (${a.overall} من 5) عن ${about}`, details: a.comment ?? null,
        severity: a.overall <= 1 ? "HIGH" : "MEDIUM", assigneeId, dueAt: new Date(riyadhToday().getTime() + 2 * DAY_MS), createdById: by.userId ?? s.createdById,
      },
      select: { id: true, number: true },
    });
    lowComplaint = complaint;
    const prManagers = await sectionUsers("pr", "MANAGE");
    await notify({
      to: [assigneeId, ...prManagers], actorId: by.userId, kind: "PR", href,
      title: `تقييم منخفض من العميل ${s.client.name}: ${a.overall} من 5 (${no})`,
      body: `عن ${about}. فُتحت متابعة إجبارية في سجل التواصل والشكوى CP-${String(lowComplaint?.number ?? 0).padStart(4, "0")}، ويُحتسب ذلك في مؤشر «معرّض للفقد» حتى المعالجة.${a.comment ? `\n«${a.comment}»` : ""}`,
    });
  } else {
    // يصل إشعار للموظف المقيَّم ولمدير الحساب، ويُنبَّه المدير إن طلب العميل التواصل
    await notify({
      to: [s.employeeId, manager], actorId: by.userId, kind: "PR", href,
      title: `${a.wantsContact ? "يرغب العميل في التواصل — " : ""}تقييم ${s.client.name}: ${a.overall} من 5 (${no})`,
      body: `عن ${about}${a.comment ? `\n«${a.comment}»` : ""}`,
    });
  }
  return { ok: true, low } as const;
}

// للأهداف الشهرية وتقييم الأداء: متوسط رضا العملاء عن معاملات الموظف خلال فترة
export async function employeeCsat(userId: string, start: Date, endExclusive: Date) {
  const r = await db.survey.aggregate({
    where: { employeeId: userId, status: "ANSWERED", answeredAt: { gte: start, lt: endExclusive }, overall: { not: null } },
    _avg: { overall: true }, _count: true,
  });
  return { avg: r._avg.overall == null ? null : Math.round(r._avg.overall * 10) / 10, count: r._count };
}

// من يفتح صفحة الاستبيان: العلاقات العامة، أو من يرى المعاملة/العميل، أو الموظف المقيَّم
export function canViewSurvey(
  user: CurrentUser,
  s: { employeeId: string | null; createdById: string; transaction: { confidential: boolean; assigneeId: string | null; participants?: { userId: string }[] } | null },
) {
  if (can(user, "pr")) return true;
  if (s.employeeId === user.id || s.createdById === user.id) return true;
  if (s.transaction) {
    const t = s.transaction;
    const sees = user.isAdmin || !t.confidential || t.assigneeId === user.id || !!t.participants?.some((p) => p.userId === user.id);
    return can(user, "requests") && sees;
  }
  return can(user, "clients");
}

/** استبيان المعاملة بعد التسليم: يُنشأ إن لم يوجد (لا يُكرَّر)، والموظف المقيَّم هو المسؤول عن المعاملة */
export async function ensureTxSurvey(transactionId: string, createdById: string) {
  const tx = await db.transaction.findUnique({ where: { id: transactionId }, select: { id: true, assigneeId: true, companyId: true, company: { select: { clientId: true } }, survey: { select: { number: true } } } });
  if (!tx) return null;
  if (tx.survey) return { created: false, number: tx.survey.number };
  try {
    const s = await db.survey.create({
      data: { clientId: tx.company.clientId, companyId: tx.companyId, transactionId: tx.id, employeeId: tx.assigneeId, token: newSurveyToken(), expiresAt: new Date(Date.now() + SURVEY_DAYS * DAY_MS), createdById },
      select: { number: true },
    });
    return { created: true, number: s.number };
  } catch {
    return null; // أُنشئ بالتوازي
  }
}
