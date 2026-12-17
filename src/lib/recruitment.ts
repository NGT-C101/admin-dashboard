// التوظيف — تسميات وحسابات خالصة (تُختبر دون قاعدة بيانات)
import type { CandidateSource, CandidateStage, InterviewVerdict, JobStatus } from "@prisma/client";

export const jobNumber = (n: number) => `JOB-${String(n).padStart(3, "0")}`;
export const candidateNumber = (n: number) => `CAN-${String(n).padStart(4, "0")}`;

export const JOB_STATUS: Record<JobStatus, { label: string; cls: string }> = {
  OPEN: { label: "مفتوحة", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" },
  ON_HOLD: { label: "متوقفة مؤقتاً", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  CLOSED: { label: "مغلقة", cls: "bg-neutral-100 text-neutral-600" },
};
export const EMPLOYMENT_TYPES: Record<string, string> = { FULL_TIME: "دوام كامل", PART_TIME: "دوام جزئي", CONTRACT: "عقد مؤقت", INTERNSHIP: "تدريب تعاوني" };

// مراحل المسار بالترتيب (النشطة ثم النهائية)
export const PIPELINE: CandidateStage[] = ["NEW", "SCREENING", "INTERVIEW", "OFFER", "HIRED"];
export const ACTIVE_STAGES: CandidateStage[] = ["NEW", "SCREENING", "INTERVIEW", "OFFER"];
export const STAGE: Record<CandidateStage, { label: string; cls: string }> = {
  NEW: { label: "جديد", cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
  SCREENING: { label: "فرز أولي", cls: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200" },
  INTERVIEW: { label: "مقابلات", cls: "bg-violet-50 text-violet-800 ring-1 ring-violet-200" },
  OFFER: { label: "عرض وظيفي", cls: "bg-gold-100 text-navy-900 ring-1 ring-gold-300" },
  HIRED: { label: "عُيّن", cls: "bg-emerald-600 text-white" },
  REJECTED: { label: "مستبعد", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
  WITHDRAWN: { label: "انسحب", cls: "bg-neutral-100 text-neutral-600" },
};
export const SOURCE_LABELS: Record<CandidateSource, string> = {
  WEBSITE: "صفحة الوظائف", REFERRAL: "ترشيح موظف", LINKEDIN: "لينكدإن", AGENCY: "مكتب توظيف", WALK_IN: "حضور مباشر", OTHER: "أخرى",
};
export const MODE_LABELS: Record<string, string> = { IN_PERSON: "حضورية", ONLINE: "عن بُعد", PHONE: "هاتفية" };
export const VERDICT: Record<InterviewVerdict, { label: string; cls: string; w: number }> = {
  STRONG_YES: { label: "أوصي بشدة", cls: "text-emerald-700", w: 2 },
  YES: { label: "أوصي", cls: "text-emerald-600", w: 1 },
  MAYBE: { label: "متردد", cls: "text-amber-700", w: 0 },
  NO: { label: "لا أوصي", cls: "text-red-700", w: -2 },
};
export const REJECT_REASONS = ["لا يستوفي المتطلبات", "خبرة غير كافية", "لم يجتز المقابلة", "توقعات الراتب أعلى من الميزانية", "عدم التواصل / لم يحضر", "شُغلت الوظيفة بمرشح آخر"];

// ملخص المقابلات المكتملة: متوسط الدرجة وصافي التوصيات
export function interviewSummary(list: { status: string; score: number | null; verdict: InterviewVerdict | null }[]) {
  const done = list.filter((i) => i.status === "DONE" && i.score);
  const avg = done.length ? Math.round((done.reduce((a, i) => a + i.score!, 0) / done.length) * 10) / 10 : null;
  const net = done.reduce((a, i) => a + (i.verdict ? VERDICT[i.verdict].w : 0), 0);
  return { count: done.length, avg, net, noCount: done.filter((i) => i.verdict === "NO").length };
}

// قمع التوظيف: كم مرشحاً بلغ كل مرحلة (من بلغ مرحلة متقدمة يُحسب في كل ما قبلها)
export function funnel(cands: { stage: CandidateStage; furthest: CandidateStage }[]) {
  const rank = (s: CandidateStage) => PIPELINE.indexOf(s);
  return PIPELINE.map((s, i) => ({ stage: s, n: cands.filter((c) => Math.max(rank(c.furthest), rank(c.stage)) >= i).length }));
}

// متوسط المدة من التقديم حتى التعيين بالأيام
export function avgDaysToHire(hired: { createdAt: Date; stageChangedAt: Date }[]) {
  if (!hired.length) return null;
  return Math.round(hired.reduce((a, c) => a + (c.stageChangedAt.getTime() - c.createdAt.getTime()) / 86_400_000, 0) / hired.length);
}

// الجوال السعودي بصيغة 05XXXXXXXX (يقبل 9665… و +966…)
export function normalizeMobile(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("966")) d = "0" + d.slice(3);
  if (d.startsWith("5") && d.length === 9) d = "0" + d;
  return /^05\d{8}$/.test(d) ? d : null;
}
