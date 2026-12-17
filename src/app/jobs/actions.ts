"use server";

// التقديم على وظيفة من صفحة الوظائف العامة (بدون تسجيل دخول)
import { headers } from "next/headers";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { candidateNumber, jobNumber, normalizeMobile } from "@/lib/recruitment";
import { deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";

const CV_MAX = 5 * 1024 * 1024;
const APPLY_IP_DAILY = 3; // طلبات من نفس الجهاز يومياً
const JOB_DAILY = 200; // سقف يومي لكل وظيفة (حماية من الإغراق)

export async function applyJob(_p: FormState, fd: FormData): Promise<FormState> {
  const s = (k: string, n: number) => String(fd.get(k) ?? "").trim().slice(0, n);
  if (s("website", 200)) return { success: "تم استلام طلبك، شكراً لاهتمامك." }; // حقل خفي للروبوتات
  const number = Number(fd.get("job"));
  const job = Number.isInteger(number) ? await db.jobOpening.findFirst({ where: { number, published: true, status: "OPEN" } }) : null;
  if (!job) return { error: "هذه الوظيفة لم تعد متاحة للتقديم." };
  if (fd.get("consent") !== "on") return { error: "يرجى الموافقة على استخدام بياناتك لأغراض التوظيف" };
  const fullName = s("fullName", 100);
  if (fullName.length < 6 || !/\s/.test(fullName)) return { error: "يرجى كتابة الاسم الكامل" };
  const phone = normalizeMobile(s("phone", 20));
  if (!phone) return { error: "رقم الجوال غير صحيح (05XXXXXXXX)" };
  const email = s("email", 120) || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "البريد الإلكتروني غير صحيح" };
  const yearsRaw = s("yearsExp", 3);
  const yearsExp = yearsRaw ? Number(yearsRaw) : null;
  if (yearsExp !== null && !(Number.isInteger(yearsExp) && yearsExp >= 0 && yearsExp <= 60)) return { error: "سنوات الخبرة غير صحيحة" };

  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
  const since = new Date(Date.now() - DAY_MS);
  const [byIp, byJob, dup] = await Promise.all([
    ip ? db.candidate.count({ where: { ip, createdAt: { gte: since } } }) : Promise.resolve(0),
    db.candidate.count({ where: { jobId: job.id, source: "WEBSITE", createdAt: { gte: since } } }),
    db.candidate.findFirst({ where: { jobId: job.id, phone }, select: { id: true } }),
  ]);
  if (dup) return { error: "سبق أن تقدّمت على هذه الوظيفة، وسنتواصل معك عند الحاجة." };
  if (byIp >= APPLY_IP_DAILY || byJob >= JOB_DAILY) return { error: "تم بلوغ الحد اليومي للطلبات. يرجى المحاولة غداً." };

  const cv = fd.get("cv");
  if (!(cv instanceof File) || cv.size === 0) return { error: "يرجى إرفاق السيرة الذاتية (PDF)" };
  if (cv.size > CV_MAX) return { error: "حجم السيرة الذاتية يتجاوز 5 ميجابايت" };
  const buf = Buffer.from(await cv.arrayBuffer());
  if (detectType(buf)?.ext !== "pdf") return { error: "يُقبل ملف PDF فقط للسيرة الذاتية" };

  const hr = await sectionUsers("employees", "MANAGE");
  const owner = job.hiringManagerId ?? job.createdById; // السجلات تتطلب مستخدماً: تُنسب لمدير التوظيف
  const key = await saveFile(buf, "pdf");
  let c;
  try {
    c = await db.candidate.create({
      data: {
        jobId: job.id, fullName, phone, email, yearsExp, city: s("city", 60) || null, currentTitle: s("currentTitle", 120) || null,
        coverNote: s("coverNote", 1500) || null, source: "WEBSITE", ip,
        notes: { create: { kind: "STAGE", text: "تقدّم من صفحة الوظائف" } },
        documents: { create: { type: "OTHER", title: "السيرة الذاتية (من المتقدم) — يُرجى التحقق", fileName: (cv.name.replace(/[\\/]/g, "_").slice(0, 200) || "cv.pdf"), mimeType: "application/pdf", size: buf.length, storageKey: key, uploadedById: owner } },
      },
    });
  } catch (e) {
    await deleteStoredFile(key);
    throw e;
  }
  await notify({ to: [job.hiringManagerId, ...hr], kind: "HR", href: `/employees/recruitment/candidates/${c.id}`, title: `متقدم جديد على ${job.title} (${jobNumber(job.number)})`, body: candidateNumber(c.number) });
  return { success: `تم استلام طلبك برقم ${candidateNumber(c.number)}. شكراً لاهتمامك بالانضمام إلينا، وسنتواصل معك إذا تناسبت مؤهلاتك مع الوظيفة.` };
}
