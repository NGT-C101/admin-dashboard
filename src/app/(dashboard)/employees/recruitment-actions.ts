"use server";

import type { CandidateSource, CandidateStage, InterviewVerdict, JobStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireUser, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { formatDateTime } from "@/lib/format";
import { startLifecycle, templatesFor } from "@/lib/onboarding-server";
import { notify, sectionUsers } from "@/lib/notifications";
import { EMPLOYMENT_TYPES, PIPELINE, SOURCE_LABELS, STAGE, VERDICT, candidateNumber, jobNumber, normalizeMobile } from "@/lib/recruitment";
import { applyEmployeeSectionPerms } from "@/lib/section-perms";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS, parseDateKey, riyadhDateTime } from "@/lib/time";

const BASE = "/employees/recruitment";
const txt = (fd: FormData, k: string, max = 2000) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const day = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null;
};
const int = (fd: FormData, k: string, min: number, max: number) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
};
const reval = (jobId?: string, candId?: string) => {
  revalidatePath(BASE);
  if (jobId) revalidatePath(`${BASE}/${jobId}`);
  if (candId) revalidatePath(`${BASE}/candidates/${candId}`);
};

const editor = (u: CurrentUser) => can(u, "employees", "EDIT");
async function loadCand(id: string) {
  return db.candidate.findUnique({ where: { id }, include: { job: { select: { id: true, title: true, number: true, hiringManagerId: true, createdById: true, headcount: true, orgUnitId: true, employmentType: true } } } });
}
// من يدير ملف المرشح: محرر الموظفين أو مدير التوظيف للوظيفة
const manages = (u: CurrentUser, c: { job: { hiringManagerId: string | null } }) => editor(u) || c.job.hiringManagerId === u.id;

// ——— الوظائف ———
export async function saveJob(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!editor(user)) return { error: "ليست لديك صلاحية على التوظيف" };
  const id = String(fd.get("id") ?? "");
  const title = txt(fd, "title", 120);
  if (!title || title.length < 3) return { error: "يرجى كتابة المسمى الوظيفي" };
  const description = txt(fd, "description", 5000);
  if (!description || description.length < 20) return { error: "يرجى كتابة وصف الوظيفة (20 حرفاً على الأقل)" };
  const headcount = int(fd, "headcount", 1, 50) ?? 1;
  if (Number.isNaN(headcount)) return { error: "عدد الشواغر بين 1 و50" };
  const employmentType = String(fd.get("employmentType") ?? "FULL_TIME");
  if (!EMPLOYMENT_TYPES[employmentType]) return { error: "نوع التوظيف غير صحيح" };
  const orgUnitId = txt(fd, "orgUnitId", 40);
  if (orgUnitId && !(await db.orgUnit.findUnique({ where: { id: orgUnitId }, select: { id: true } }))) return { error: "الإدارة غير موجودة" };
  const hiringManagerId = txt(fd, "hiringManagerId", 40);
  if (hiringManagerId && !(await db.user.findFirst({ where: { id: hiringManagerId, active: true }, select: { id: true } }))) return { error: "مدير التوظيف غير متاح" };
  const data = {
    title, description, headcount, employmentType, orgUnitId, hiringManagerId,
    location: txt(fd, "location", 120), requirements: txt(fd, "requirements", 5000),
    published: fd.get("published") === "on", targetDate: day(fd, "targetDate"),
  };
  if (id) {
    await db.jobOpening.update({ where: { id }, data });
    reval(id);
    return { success: "تم حفظ الوظيفة" };
  }
  const job = await db.jobOpening.create({ data: { ...data, createdById: user.id } });
  if (hiringManagerId && hiringManagerId !== user.id)
    await notify({ to: [hiringManagerId], actorId: user.id, kind: "HR", href: `${BASE}/${job.id}`, title: `عُيّنت مديراً للتوظيف على وظيفة ${title} (${jobNumber(job.number)})` });
  reval();
  redirect(`${BASE}/${job.id}`);
}

export async function setJobStatus(fd: FormData) {
  const user = await requireUser();
  if (!editor(user)) return;
  const id = String(fd.get("id"));
  const status = String(fd.get("status")) as JobStatus;
  if (!["OPEN", "ON_HOLD", "CLOSED"].includes(status)) return;
  await db.jobOpening.update({ where: { id }, data: { status, closedAt: status === "CLOSED" ? new Date() : null } });
  reval(id);
}

// ——— المرشحون ———
async function storeCv(fd: FormData, uploaderId: string, candidateId: string, title: string) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  if (files.reduce((n, f) => n + f.size, 0) > MAX_FILE_BYTES) return "إجمالي حجم المرفقات يتجاوز 10 ميجابايت";
  const ups: { buf: Buffer; name: string; ext: string; mime: string }[] = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    const k = detectType(buf);
    if (!k) return `الملف «${f.name.slice(0, 60)}» غير مدعوم. يُقبل PDF أو صورة فقط`;
    ups.push({ buf, name: f.name.replace(/[\\/]/g, "_").slice(0, 200) || `cv.${k.ext}`, ext: k.ext, mime: k.mime });
  }
  const keys: string[] = [];
  try {
    for (const u of ups) keys.push(await saveFile(u.buf, u.ext));
    await db.document.createMany({ data: ups.map((u, i) => ({ type: "OTHER" as const, title, fileName: u.name, mimeType: u.mime, size: u.buf.length, storageKey: keys[i], uploadedById: uploaderId, candidateId })) });
  } catch (e) {
    await Promise.all(keys.map((k) => deleteStoredFile(k)));
    throw e;
  }
  return null;
}

export async function addCandidate(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const job = await db.jobOpening.findUnique({ where: { id: String(fd.get("jobId")) } });
  if (!job) return { error: "الوظيفة غير موجودة" };
  if (!editor(user) && job.hiringManagerId !== user.id) return { error: "ليست لديك صلاحية على هذه الوظيفة" };
  if (job.status === "CLOSED") return { error: "الوظيفة مغلقة" };
  const fullName = txt(fd, "fullName", 100);
  if (!fullName || fullName.length < 3) return { error: "يرجى كتابة اسم المرشح" };
  const phone = normalizeMobile(String(fd.get("phone") ?? ""));
  if (!phone) return { error: "رقم الجوال غير صحيح (05XXXXXXXX)" };
  const email = txt(fd, "email", 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "البريد الإلكتروني غير صحيح" };
  if (await db.candidate.findFirst({ where: { jobId: job.id, phone } })) return { error: "هذا المرشح مسجّل على الوظيفة من قبل" };
  const yearsExp = int(fd, "yearsExp", 0, 60), noticeDays = int(fd, "noticeDays", 0, 365);
  if (Number.isNaN(yearsExp) || Number.isNaN(noticeDays)) return { error: "سنوات الخبرة أو مدة الإشعار غير صحيحة" };
  const source = String(fd.get("source") ?? "OTHER") as CandidateSource;
  if (!SOURCE_LABELS[source]) return { error: "مصدر المرشح غير صحيح" };
  const referredById = source === "REFERRAL" ? txt(fd, "referredById", 40) : null;
  if (source === "REFERRAL" && !referredById) return { error: "اختر الموظف الذي رشّحه" };
  const c = await db.candidate.create({
    data: {
      jobId: job.id, fullName, phone, email, nationality: txt(fd, "nationality", 60), city: txt(fd, "city", 60), currentTitle: txt(fd, "currentTitle", 120),
      yearsExp, noticeDays, coverNote: txt(fd, "coverNote", 2000), source, referredById,
      notes: { create: { authorId: user.id, kind: "STAGE", text: `أُضيف المرشح (${SOURCE_LABELS[source]})` } },
    },
  });
  const err = await storeCv(fd, user.id, c.id, "السيرة الذاتية");
  if (err) {
    await db.candidate.delete({ where: { id: c.id } });
    return { error: err };
  }
  reval(job.id);
  return { success: `تمت إضافة ${fullName} (${candidateNumber(c.number)})` };
}

export async function attachCandidateFile(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const c = await loadCand(String(fd.get("id")));
  if (!c || !manages(user, c)) return { error: "غير متاح" };
  if ((await db.document.count({ where: { candidateId: c.id } })) >= 8) return { error: "الحد الأقصى 8 مرفقات للمرشح" };
  const err = await storeCv(fd, user.id, c.id, txt(fd, "title", 100) ?? "مرفق");
  if (err) return { error: err };
  reval(c.jobId, c.id);
  return { success: "تم رفع المرفق" };
}

const RANK = (s: CandidateStage) => PIPELINE.indexOf(s);

export async function moveStage(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const c = await loadCand(String(fd.get("id")));
  if (!c || !manages(user, c)) return { error: "ليست لديك صلاحية على هذا المرشح" };
  if (c.stage === "HIRED") return { error: "عُيّن المرشح، ولا يمكن تغيير مرحلته" };
  const to = String(fd.get("stage")) as CandidateStage;
  if (!STAGE[to] || to === "HIRED") return { error: "المرحلة غير صحيحة (التعيين من زر «تعيين»)" };
  if (to === c.stage) return { error: "المرشح في هذه المرحلة أصلاً" };
  const reason = txt(fd, "reason", 300);
  if (to === "REJECTED" && !reason) return { error: "يرجى ذكر سبب الاستبعاد" };
  const startDate = to === "OFFER" ? day(fd, "startDate") : undefined;
  const furthest = RANK(to) > RANK(c.furthest) ? to : c.furthest;
  await db.candidate.update({
    where: { id: c.id },
    data: { stage: to, stageChangedAt: new Date(), furthest, rejectReason: to === "REJECTED" ? reason : null, ...(startDate !== undefined ? { startDate } : {}),
      notes: { create: { authorId: user.id, kind: "STAGE", text: `${STAGE[c.stage].label} ← ${STAGE[to].label}${reason ? ` — ${reason}` : ""}` } } },
  });
  // إلغاء المقابلات المجدولة عند الاستبعاد أو الانسحاب
  if (to === "REJECTED" || to === "WITHDRAWN") await db.interview.updateMany({ where: { candidateId: c.id, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
  reval(c.jobId, c.id);
  return { success: `نُقل إلى «${STAGE[to].label}»` };
}

export async function addCandidateNote(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const c = await db.candidate.findUnique({ where: { id: String(fd.get("id")) }, include: { job: { select: { hiringManagerId: true } }, interviews: { select: { interviewerId: true } } } });
  if (!c || !(manages(user, c) || c.interviews.some((i) => i.interviewerId === user.id))) return { error: "غير متاح" };
  const text = txt(fd, "text", 2000);
  if (!text || text.length < 3) return { error: "اكتب الملاحظة" };
  await db.candidateNote.create({ data: { candidateId: c.id, authorId: user.id, text } });
  reval(c.jobId, c.id);
  return { success: "تمت إضافة الملاحظة" };
}

// ——— المقابلات ———
export async function scheduleInterview(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const c = await loadCand(String(fd.get("id")));
  if (!c || !manages(user, c)) return { error: "ليست لديك صلاحية على هذا المرشح" };
  if (!["NEW", "SCREENING", "INTERVIEW", "OFFER"].includes(c.stage)) return { error: "المرشح خارج مسار التوظيف" };
  const v = String(fd.get("at") ?? "");
  const m = v.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
  if (!m) return { error: "يرجى تحديد تاريخ المقابلة ووقتها" };
  const at = riyadhDateTime(parseDateKey(m[1]), m[2]);
  if (at.getTime() < Date.now() - 3600_000) return { error: "موعد المقابلة في الماضي" };
  const interviewerId = String(fd.get("interviewerId") ?? "");
  if (!(await db.user.findFirst({ where: { id: interviewerId, active: true }, select: { id: true } }))) return { error: "اختر من سيجري المقابلة" };
  const mode = String(fd.get("mode") ?? "IN_PERSON");
  if (!["IN_PERSON", "ONLINE", "PHONE"].includes(mode)) return { error: "نوع المقابلة غير صحيح" };
  const clash = await db.interview.findFirst({ where: { interviewerId, status: "SCHEDULED", at: { gt: new Date(at.getTime() - 45 * 60_000), lt: new Date(at.getTime() + 45 * 60_000) } } });
  if (clash) return { error: `لدى المقابِل مقابلة أخرى في ${formatDateTime(clash.at)}` };
  await db.interview.create({ data: { candidateId: c.id, at, mode, place: txt(fd, "place", 300), interviewerId, createdById: user.id } });
  if (c.stage === "NEW" || c.stage === "SCREENING")
    await db.candidate.update({ where: { id: c.id }, data: { stage: "INTERVIEW", stageChangedAt: new Date(), furthest: RANK(c.furthest) > RANK("INTERVIEW") ? c.furthest : "INTERVIEW",
      notes: { create: { authorId: user.id, kind: "STAGE", text: `${STAGE[c.stage].label} ← ${STAGE.INTERVIEW.label} (جُدولت مقابلة)` } } } });
  await notify({ to: [interviewerId], actorId: user.id, kind: "HR", href: `${BASE}/candidates/${c.id}`, title: `مقابلة توظيف ${formatDateTime(at)}`, body: `وظيفة ${c.job.title} — المرشح ${candidateNumber(c.number)}` });
  reval(c.jobId, c.id);
  return { success: "جُدولت المقابلة وأُبلغ المقابِل" };
}

export async function interviewFeedback(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const iv = await db.interview.findUnique({ where: { id: String(fd.get("id")) }, include: { candidate: { include: { job: { select: { hiringManagerId: true, createdById: true, title: true } } } } } });
  if (!iv || (iv.interviewerId !== user.id && !editor(user))) return { error: "غير متاح" };
  if (iv.status === "CANCELLED") return { error: "أُلغيت هذه المقابلة" };
  const score = Number(fd.get("score"));
  if (!(score >= 1 && score <= 5)) return { error: "اختر الدرجة من 1 إلى 5" };
  const verdict = String(fd.get("verdict")) as InterviewVerdict;
  if (!VERDICT[verdict]) return { error: "اختر توصيتك" };
  const feedback = txt(fd, "feedback", 3000);
  if (!feedback || feedback.length < 10) return { error: "اكتب ملاحظاتك عن المقابلة (10 أحرف على الأقل)" };
  await db.interview.update({ where: { id: iv.id }, data: { status: "DONE", score, verdict, feedback } });
  const to = [iv.candidate.job.hiringManagerId ?? iv.candidate.job.createdById, iv.createdById];
  await notify({ to, actorId: user.id, kind: "HR", href: `${BASE}/candidates/${iv.candidateId}`, title: `تقييم مقابلة: ${VERDICT[verdict].label} (${score}/5)`, body: `${iv.candidate.job.title} — ${candidateNumber(iv.candidate.number)}` });
  reval(iv.candidate.jobId, iv.candidateId);
  return { success: "تم حفظ تقييم المقابلة" };
}

export async function cancelInterview(fd: FormData) {
  const user = await requireUser();
  const iv = await db.interview.findUnique({ where: { id: String(fd.get("id")) }, include: { candidate: { include: { job: { select: { hiringManagerId: true } } } } } });
  if (!iv || iv.status !== "SCHEDULED" || !manages(user, iv.candidate)) return;
  await db.interview.update({ where: { id: iv.id }, data: { status: "CANCELLED" } });
  if (iv.interviewerId !== user.id) await notify({ to: [iv.interviewerId], actorId: user.id, kind: "HR", href: `${BASE}/candidates/${iv.candidateId}`, title: `أُلغيت مقابلة ${formatDateTime(iv.at)}` });
  reval(iv.candidate.jobId, iv.candidateId);
}

// ——— التعيين: ينشئ ملف الموظف مع قائمة التهيئة ———
export async function hireCandidate(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!editor(user)) return { error: "التعيين يتطلب صلاحية التعديل على الموظفين" };
  const c = await loadCand(String(fd.get("id")));
  if (!c) return { error: "المرشح غير موجود" };
  if (c.stage !== "OFFER") return { error: "يُعيّن المرشح بعد قبوله العرض الوظيفي (مرحلة «عرض وظيفي»)" };
  const startDate = day(fd, "startDate") ?? c.startDate;
  if (!startDate) return { error: "يرجى تحديد تاريخ المباشرة" };
  const unit = c.job.orgUnitId ? await db.orgUnit.findUnique({ where: { id: c.job.orgUnitId }, select: { id: true, managerId: true, section: { select: { name: true } } } }) : null;
  const tpl = await templatesFor("ONBOARDING");
  const empType = ({ FULL_TIME: "FULL_TIME", PART_TIME: "PART_TIME", CONTRACT: "TEMPORARY", INTERNSHIP: "TRAINEE" } as const)[c.job.employmentType as "FULL_TIME"] ?? "FULL_TIME";
  let employeeId = "";
  try {
    await db.$transaction(async (tx) => {
      const fresh = await tx.candidate.updateMany({ where: { id: c.id, stage: "OFFER" }, data: { stage: "HIRED", furthest: "HIRED", stageChangedAt: new Date(), startDate } });
      if (!fresh.count) throw new Error("STALE");
      const e = await tx.employee.create({
        data: {
          fullName: c.fullName, phone: c.phone, personalEmail: c.email, nationality: c.nationality, jobTitle: c.job.title, employmentType: empType,
          hireDate: startDate, probationEnd: new Date(startDate.getTime() + 89 * DAY_MS),
          orgUnitId: unit?.id ?? null, orgDepartment: unit?.section.name ?? null, managerId: unit?.managerId ?? null,
        },
      });
      employeeId = e.id;
      await tx.candidate.update({ where: { id: c.id }, data: { employeeId: e.id, notes: { create: { authorId: user.id, kind: "STAGE", text: "عرض وظيفي ← عُيّن، وأُنشئ ملف الموظف وقائمة التهيئة" } } } });
      await startLifecycle(tx, e.id, "ONBOARDING", startDate, tpl);
      // السيرة الذاتية تنتقل لمستندات الموظف (تبقى مرتبطة بملف التوظيف أيضاً للاطلاع)
      await tx.document.updateMany({ where: { candidateId: c.id }, data: { employeeId: e.id } });
    });
  } catch (e) {
    if (e instanceof Error && e.message === "STALE") return { error: "تغيّرت حالة المرشح، أعد تحميل الصفحة" };
    throw e;
  }
  await applyEmployeeSectionPerms(employeeId);
  // اكتمال الشواغر يغلق الوظيفة
  const hired = await db.candidate.count({ where: { jobId: c.jobId, stage: "HIRED" } });
  if (hired >= c.job.headcount) await db.jobOpening.update({ where: { id: c.jobId }, data: { status: "CLOSED", closedAt: new Date() } });
  const hr = await sectionUsers("employees", "MANAGE");
  await notify({ to: [...hr, c.job.hiringManagerId], actorId: user.id, kind: "HR", href: `/employees/profiles/${employeeId}`, title: `موظف جديد: ${c.fullName} (${c.job.title})`, body: "أُنشئ ملفه وقائمة التهيئة — يرجى استكمال بياناته" });
  reval(c.jobId, c.id);
  revalidatePath("/employees/profiles");
  redirect(`/employees/profiles/${employeeId}`);
}
