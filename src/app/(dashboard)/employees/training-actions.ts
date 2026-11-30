"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { riyadhToday } from "@/lib/time";
import { addMonthsToDate, canManageTraining, certNumber, courseNumber, hoursText, saveTrainingSettings } from "@/lib/training";

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "يرجى إدخال تاريخ صحيح").transform((v) => new Date(`${v}T00:00:00Z`));
const optDate = z.string().optional().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null));
const num = (msg: string, max: number) => z.string().optional().transform((v, ctx) => {
  const s = (v ?? "").replace(/[,٬\s]/g, "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > max) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return n;
});

async function hrOnly() {
  const user = await requireSection("employees", "EDIT");
  if (!canManageTraining(user)) redirect("/");
  return user;
}
function reval(courseId?: string) {
  revalidatePath("/employees/training");
  if (courseId) revalidatePath(`/employees/training/${courseId}`);
  revalidatePath("/me");
}
const courseLink = (id: string) => `/employees/training/${id}`;

// ===== الدورة: إضافة وتعديل =====
const courseSchema = z.object({
  title: z.string().trim().min(3, "يرجى كتابة اسم الدورة").max(200),
  provider: text(200),
  kind: z.enum(["INTERNAL", "EXTERNAL", "ONLINE"]),
  category: text(100),
  startDate: date,
  endDate: optDate,
  hours: num("عدد الساعات غير صحيح", 2000),
  cost: num("التكلفة غير صحيحة", 10_000_000),
  location: text(200),
  description: text(3000),
  certName: text(200),
  certValidMonths: num("صلاحية الشهادة بالأشهر من 1 إلى 120", 120),
});

function readCourse(fd: FormData) {
  const p = courseSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) } as const;
  const d = p.data;
  if (d.endDate && d.endDate < d.startDate) return { error: "تاريخ النهاية قبل تاريخ البداية" } as const;
  if (d.certValidMonths !== null && (!Number.isInteger(d.certValidMonths) || d.certValidMonths < 1)) return { error: "صلاحية الشهادة بالأشهر من 1 إلى 120" } as const;
  if (!d.certName && d.certValidMonths) return { error: "اكتب اسم الشهادة الممنوحة أو اترك مدة الصلاحية فارغة" } as const;
  return { data: d } as const;
}

async function activeEmployees(ids: string[]) {
  if (!ids.length) return [];
  return db.employee.findMany({ where: { id: { in: ids }, status: { not: "TERMINATED" } }, select: { id: true, userId: true, fullName: true } });
}

async function notifyEnrolled(userIds: (string | null)[], actorId: string, c: { id: string; number: number; title: string; startDate: Date; endDate: Date | null }) {
  // دورة سابقة تُسجَّل بأثر رجعي: لا داعي لإشعار «تم تسجيلك»
  if ((c.endDate ?? c.startDate) < riyadhToday()) return;
  await notify({
    to: userIds, actorId, kind: "HR", href: "/me",
    title: `تم تسجيلك في الدورة التدريبية «${c.title}» (${courseNumber(c.number)})`,
    body: `تبدأ في ${formatDate(c.startDate)}`,
  });
}

export async function saveCourse(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await hrOnly();
  const r = readCourse(fd);
  if ("error" in r) return { error: r.error };
  const id = String(fd.get("id") ?? "");
  if (id) {
    const c = await db.trainingCourse.findUnique({ where: { id } });
    if (!c) return { error: "الدورة غير موجودة" };
    if (c.status === "CANCELLED") return { error: "الدورة ملغاة" };
    await db.trainingCourse.update({ where: { id }, data: r.data });
    reval(id);
    return { success: "تم حفظ بيانات الدورة" };
  }
  const emps = await activeEmployees(fd.getAll("employeeIds").map(String).filter(Boolean));
  const c = await db.trainingCourse.create({
    data: { ...r.data, createdById: user.id, trainees: { create: emps.map((e) => ({ employeeId: e.id })) } },
  });
  if (emps.length) await notifyEnrolled(emps.map((e) => e.userId), user.id, c);
  reval();
  redirect(courseLink(c.id));
}

// ===== المتدربون =====
export async function enrollTrainees(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await hrOnly();
  const c = await db.trainingCourse.findUnique({ where: { id: String(fd.get("courseId")) }, include: { trainees: { select: { employeeId: true } } } });
  if (!c || c.status === "CANCELLED") return { error: "الدورة غير متاحة" };
  const have = new Set(c.trainees.map((t) => t.employeeId));
  const emps = (await activeEmployees(fd.getAll("employeeIds").map(String).filter(Boolean))).filter((e) => !have.has(e.id));
  if (!emps.length) return { error: "اختر موظفاً واحداً على الأقل غير مسجّل في الدورة" };
  await db.trainingEnrollment.createMany({ data: emps.map((e) => ({ courseId: c.id, employeeId: e.id, status: c.status === "COMPLETED" ? "ABSENT" : "ENROLLED" })) });
  if (c.status !== "COMPLETED") await notifyEnrolled(emps.map((e) => e.userId), user.id, c);
  reval(c.id);
  return { success: emps.length === 1 ? `تم تسجيل ${emps[0].fullName}` : `تم تسجيل ${emps.length} موظفين` };
}

export async function removeTrainee(fd: FormData) {
  await hrOnly();
  const t = await db.trainingEnrollment.findUnique({ where: { id: String(fd.get("id")) }, include: { certificate: { select: { id: true } }, course: { select: { status: true } } } });
  if (!t) return;
  // بعد رصد النتائج لا يُحذف من أتمّ الدورة وله شهادة (تُعدّل النتيجة بدلاً من ذلك)
  if (t.certificate) return;
  await db.trainingEnrollment.delete({ where: { id: t.id } });
  reval(t.courseId);
}

// ===== رصد النتائج وإنهاء الدورة (يمكن إعادته لتصحيح النتائج) =====
export async function completeCourse(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await hrOnly();
  const c = await db.trainingCourse.findUnique({
    where: { id: String(fd.get("courseId")) },
    include: { trainees: { include: { employee: { select: { userId: true } }, certificate: { select: { id: true, storageKey: true } } } } },
  });
  if (!c || c.status === "CANCELLED") return { error: "الدورة غير متاحة" };
  if (!c.trainees.length) return { error: "لا يوجد متدربون مسجّلون في الدورة" };
  const issued = c.endDate ?? c.startDate;
  const expires = c.certName && c.certValidMonths ? addMonthsToDate(issued, c.certValidMonths) : null;

  const results: { id: string; status: "COMPLETED" | "ABSENT" | "WITHDRAWN"; score: number | null }[] = [];
  for (const t of c.trainees) {
    const st = String(fd.get(`res_${t.id}`) ?? "");
    if (!["COMPLETED", "ABSENT", "WITHDRAWN"].includes(st)) return { error: "يرجى تحديد نتيجة كل متدرب" };
    const raw = String(fd.get(`score_${t.id}`) ?? "").trim().replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 1632));
    const score = raw === "" ? null : Number(raw);
    if (score !== null && (!Number.isInteger(score) || score < 0 || score > 100)) return { error: "الدرجة رقم صحيح من 0 إلى 100" };
    results.push({ id: t.id, status: st as never, score: st === "COMPLETED" ? score : null });
  }

  const newlyDone: (string | null)[] = [];
  let created = 0, removed = 0;
  await db.$transaction(async (tx) => {
    for (const r of results) {
      const t = c.trainees.find((x) => x.id === r.id)!;
      await tx.trainingEnrollment.update({ where: { id: t.id }, data: { status: r.status, score: r.score } });
      if (r.status === "COMPLETED" && t.status !== "COMPLETED") newlyDone.push(t.employee.userId);
      if (r.status === "COMPLETED" && c.certName && !t.certificate) {
        await tx.employeeCertificate.create({
          data: { employeeId: t.employeeId, enrollmentId: t.id, name: c.certName, issuer: c.provider ?? "الشركة", issuedAt: issued, expiresAt: expires, hours: c.hours, addedById: user.id },
        });
        created++;
      }
      // لم يعد مُتمّاً: تُحذف الشهادة الصادرة تلقائياً إن لم يُرفع لها ملف، وإلا تبقى منفصلة عن الدورة
      if (r.status !== "COMPLETED" && t.certificate) {
        if (t.certificate.storageKey) await tx.employeeCertificate.update({ where: { id: t.certificate.id }, data: { enrollmentId: null } });
        else await tx.employeeCertificate.delete({ where: { id: t.certificate.id } });
        removed++;
      }
    }
    await tx.trainingCourse.update({ where: { id: c.id }, data: { status: "COMPLETED", completedAt: c.completedAt ?? new Date() } });
  });
  if (newlyDone.length) {
    await notify({
      to: newlyDone, actorId: user.id, kind: "HR", href: "/me",
      title: `أتممت الدورة التدريبية «${c.title}»${c.certName ? " وأُضيفت الشهادة إلى ملفك" : ""}`,
      body: c.hours ? `ساعات التدريب: ${hoursText(Number(c.hours))}` : undefined,
    });
  }
  reval(c.id);
  const done = results.filter((r) => r.status === "COMPLETED").length;
  return { success: `تم رصد النتائج: أتمّ الدورة ${done} من ${results.length}${created ? ` · صدرت ${created} شهادة` : ""}${removed ? ` · أُلغيت ${removed} شهادة` : ""}` };
}

export async function cancelCourse(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await hrOnly();
  const c = await db.trainingCourse.findUnique({ where: { id: String(fd.get("courseId")) }, include: { trainees: { where: { status: "ENROLLED" }, select: { employee: { select: { userId: true } } } } } });
  if (!c || c.status !== "PLANNED") return { error: "لا يمكن إلغاء هذه الدورة" };
  const reason = String(fd.get("reason") ?? "").trim();
  if (!reason) return { error: "يرجى كتابة سبب الإلغاء" };
  await db.trainingCourse.update({ where: { id: c.id }, data: { status: "CANCELLED", description: [c.description, `سبب الإلغاء: ${reason}`].filter(Boolean).join("\n") } });
  await notify({ to: c.trainees.map((t) => t.employee.userId), actorId: user.id, kind: "HR", href: "/me", title: `أُلغيت الدورة التدريبية «${c.title}»`, body: reason });
  reval(c.id);
  return { success: "تم إلغاء الدورة" };
}

export async function deleteCourse(fd: FormData) {
  await hrOnly();
  const c = await db.trainingCourse.findUnique({ where: { id: String(fd.get("courseId")) }, include: { trainees: { select: { certificate: { select: { id: true } } } } } });
  if (!c || c.trainees.some((t) => t.certificate)) return;
  await db.trainingCourse.delete({ where: { id: c.id } });
  reval();
  redirect("/employees/training");
}

// ===== الشهادات =====
const certSchema = z.object({
  employeeId: z.string().min(1, "يرجى اختيار الموظف"),
  name: z.string().trim().min(2, "يرجى كتابة اسم الشهادة").max(200),
  issuer: text(200),
  certNumber: text(100),
  issuedAt: optDate,
  expiresAt: optDate,
  hours: num("عدد الساعات غير صحيح", 2000),
  note: text(1000),
});

async function readFile(fd: FormData) {
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return null;
  if (f.size > MAX_FILE_BYTES) return { error: "حجم الملف أكبر من 10 ميجا" } as const;
  const buf = Buffer.from(await f.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "نوع الملف غير مدعوم (PDF أو صورة فقط)" } as const;
  return { buf, kind, name: f.name.slice(0, 200), size: f.size } as const;
}

export async function saveCertificate(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await hrOnly();
  const p = certSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  if (d.issuedAt && d.expiresAt && d.expiresAt < d.issuedAt) return { error: "تاريخ الانتهاء قبل تاريخ الإصدار" };
  const file = await readFile(fd);
  if (file && "error" in file) return { error: file.error };
  const id = String(fd.get("id") ?? "");
  const old = id ? await db.employeeCertificate.findUnique({ where: { id } }) : null;
  if (id && !old) return { error: "الشهادة غير موجودة" };
  if (!old && !(await db.employee.count({ where: { id: d.employeeId } }))) return { error: "الموظف غير موجود" };

  const fileData = file ? { fileName: file.name, mimeType: file.kind.mime, size: file.size, storageKey: await saveFile(file.buf, file.kind.ext) } : {};
  if (old) {
    const { employeeId: _e, ...rest } = d; // لا يتغيّر صاحب الشهادة بعد تسجيلها
    void _e;
    await db.employeeCertificate.update({ where: { id: old.id }, data: { ...rest, ...fileData } });
    if (file && old.storageKey) await deleteStoredFile(old.storageKey);
    reval();
    revalidatePath(`/employees/training/certs/${old.id}`);
    revalidatePath(`/employees/profiles/${old.employeeId}`);
    return { success: "تم حفظ الشهادة" };
  }
  const cert = await db.employeeCertificate.create({ data: { ...d, ...fileData, addedById: user.id } });
  const emp = await db.employee.findUnique({ where: { id: d.employeeId }, select: { userId: true } });
  await notify({ to: [emp?.userId], actorId: user.id, kind: "HR", href: "/me", title: `أُضيفت شهادة «${d.name}» إلى ملفك (${certNumber(cert.number)})` });
  reval();
  revalidatePath(`/employees/profiles/${d.employeeId}`);
  return { success: `تم تسجيل الشهادة ${certNumber(cert.number)}` };
}

export async function removeCertificateFile(fd: FormData) {
  await hrOnly();
  const c = await db.employeeCertificate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c?.storageKey) return;
  await db.employeeCertificate.update({ where: { id: c.id }, data: { storageKey: null, fileName: null, mimeType: null, size: null } });
  await deleteStoredFile(c.storageKey);
  revalidatePath(`/employees/training/certs/${c.id}`);
}

export async function deleteCertificate(fd: FormData) {
  await hrOnly();
  const c = await db.employeeCertificate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c) return;
  await db.employeeCertificate.delete({ where: { id: c.id } });
  if (c.storageKey) await deleteStoredFile(c.storageKey);
  reval();
  redirect("/employees/training?tab=certs");
}

// ===== إعدادات التذكير =====
export async function saveTrainingSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await hrOnly();
  const raw = String(fd.get("remindDays") ?? "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
  const days = [...new Set(raw.split(/[^\d]+/).filter(Boolean).map(Number))].filter((n) => n >= 1 && n <= 365).sort((a, b) => b - a);
  if (!days.length || days.length > 5) return { error: "اكتب من 1 إلى 5 مدد بالأيام (من 1 إلى 365) مثل: 60، 30، 7" };
  await saveTrainingSettings({ remindDays: days });
  reval();
  return { success: `تم الحفظ: يصل التذكير قبل انتهاء الشهادة بالمدد (بالأيام): ${days.join("، ")}` };
}
