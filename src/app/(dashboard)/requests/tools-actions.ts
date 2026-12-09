"use server";

// أدوات المعاملات: القوالب، الفلاتر المحفوظة، موافقة العميل الإلكترونية، تتبع الوقت
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { date, num, text } from "@/lib/pr-form";
import { riyadhToday } from "@/lib/time";
import { newTrackToken } from "@/lib/track";
import { canSeeTx } from "@/lib/transactions";
import { cleanFilterQuery } from "@/lib/tx-tools";

const href = (id: string) => `/requests/all/${id}`;

async function visibleTx(id: string, level: "VIEW" | "EDIT" = "EDIT") {
  const user = await requireSection("requests", level);
  const tx = await db.transaction.findUnique({
    where: { id }, include: { stage: { select: { kind: true } }, participants: { select: { userId: true } } },
  });
  return { user, tx: tx && canSeeTx(user, tx) ? tx : null };
}

// ===== قوالب المعاملات =====
const tplSchema = z.object({
  name: z.string().trim().min(2, "يرجى إدخال اسم القالب").max(80),
  title: z.string().trim().min(3, "يرجى إدخال عنوان المعاملة المقترح").max(200),
  description: text(2000),
  serviceTypeId: text(40),
  assigneeId: text(40),
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  fee: num("يرجى إدخال أتعاب صحيحة", 10_000_000),
  govFees: num("يرجى إدخال رسوم صحيحة", 10_000_000),
  confidential: z.string().optional().transform((v) => v === "on"),
  steps: z.string().max(4000).optional().transform((v) => (v ?? "").split("\n").map((s) => s.trim().slice(0, 150)).filter(Boolean).slice(0, 30)),
});

export async function saveTemplate(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const parsed = tplSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (d.serviceTypeId && !(await db.serviceType.findUnique({ where: { id: d.serviceTypeId }, select: { id: true } }))) return { error: "الخدمة غير موجودة" };
  if (d.assigneeId && !(await db.user.findFirst({ where: { id: d.assigneeId, active: true }, select: { id: true } }))) return { error: "الموظف غير موجود" };
  const id = String(fd.get("id") ?? "");
  if (id) {
    const old = await db.txTemplate.findUnique({ where: { id }, select: { createdById: true } });
    if (!old) return { error: "القالب غير موجود" };
    if (old.createdById !== user.id && !can(user, "requests", "MANAGE")) return { error: "يعدّل القالب منشئه أو صاحب الإدارة الكاملة" };
    await db.txTemplate.update({ where: { id }, data: d });
  } else {
    await db.txTemplate.create({ data: { ...d, createdById: user.id } });
  }
  revalidatePath("/requests/templates");
  revalidatePath("/requests/all/new");
  return { success: id ? "تم حفظ القالب" : "تمت إضافة القالب" };
}

export async function toggleTemplate(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const t = await db.txTemplate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t || (t.createdById !== user.id && !can(user, "requests", "MANAGE"))) return;
  await db.txTemplate.update({ where: { id: t.id }, data: { active: !t.active } });
  revalidatePath("/requests/templates");
  revalidatePath("/requests/all/new");
}

export async function deleteTemplate(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const t = await db.txTemplate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t || (t.createdById !== user.id && !can(user, "requests", "MANAGE"))) return;
  await db.txTemplate.delete({ where: { id: t.id } });
  revalidatePath("/requests/templates");
  revalidatePath("/requests/all/new");
}

// ===== الفلاتر المحفوظة =====
export async function saveFilter(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests");
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (name.length < 2) return { error: "يرجى إدخال اسم للفلتر" };
  const query = cleanFilterQuery(String(fd.get("query") ?? ""));
  if (!query) return { error: "اختر الفلاتر أولاً ثم احفظها" };
  const shared = fd.get("shared") === "on" && can(user, "requests", "MANAGE");
  if ((await db.txSavedFilter.count({ where: { userId: user.id } })) >= 20) return { error: "الحد الأقصى 20 فلتراً محفوظاً" };
  await db.txSavedFilter.create({ data: { userId: user.id, name, query, shared } });
  revalidatePath("/requests/all");
  return { success: shared ? "حُفظ الفلتر وأصبح متاحاً لجميع الموظفين" : "حُفظ الفلتر" };
}

export async function deleteFilter(fd: FormData) {
  const user = await requireSection("requests");
  const f = await db.txSavedFilter.findUnique({ where: { id: String(fd.get("id")) } });
  if (!f || (f.userId !== user.id && !can(user, "requests", "MANAGE"))) return;
  await db.txSavedFilter.delete({ where: { id: f.id } });
  revalidatePath("/requests/all");
}

// ===== موافقة العميل الإلكترونية =====
export async function requestApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await visibleTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة منتهية" };
  const parsed = z.object({
    title: z.string().trim().min(3, "يرجى كتابة المطلوب موافقة العميل عليه").max(200),
    details: text(2000),
    amount: num("يرجى إدخال مبلغ صحيح", 10_000_000),
  }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  if ((await db.txApproval.count({ where: { transactionId: tx.id, status: "PENDING" } })) >= 3) return { error: "يوجد 3 طلبات موافقة معلّقة — انتظر قرار العميل أو ألغِ أحدها" };
  // الموافقة تتم من رابط «تابع معاملتك»: يُفعَّل تلقائياً إن لم يكن مفعّلاً
  const enabled = !tx.trackToken;
  await db.$transaction([
    ...(enabled ? [db.transaction.update({ where: { id: tx.id }, data: { trackToken: newTrackToken() } })] : []),
    db.txApproval.create({ data: { ...parsed.data, transactionId: tx.id, requestedById: user.id } }),
    db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: user.id, external: true,
        note: `طُلبت موافقة العميل: ${parsed.data.title}${parsed.data.amount != null ? ` — ${formatSAR(parsed.data.amount)}` : ""}${parsed.data.details ? `\n${parsed.data.details}` : ""}`,
      },
    }),
  ]);
  revalidatePath(href(tx.id));
  return { success: `أُنشئ طلب الموافقة${enabled ? " وفُعّل رابط المتابعة" : ""} — أرسل الرابط للعميل من زر واتساب` };
}

export async function cancelApproval(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const a = await db.txApproval.findUnique({ where: { id: String(fd.get("id")) }, include: { transaction: { include: { participants: { select: { userId: true } } } } } });
  if (!a || a.status !== "PENDING" || !canSeeTx(user, a.transaction)) return;
  await db.$transaction([
    db.txApproval.update({ where: { id: a.id }, data: { status: "CANCELLED", decidedAt: new Date() } }),
    db.transactionEvent.create({ data: { transactionId: a.transactionId, userId: user.id, note: `أُلغي طلب موافقة العميل: ${a.title}` } }),
  ]);
  revalidatePath(href(a.transactionId));
}

// ===== تتبع الوقت =====
const MAX_DAY_MIN = 16 * 60;

export async function addTime(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await visibleTx(String(fd.get("id")), "VIEW");
  if (!tx) return { error: "المعاملة غير موجودة" };
  if (!can(user, "requests", "EDIT") && !tx.participants.some((p) => p.userId === user.id)) return { error: "ليست لديك صلاحية" };
  const parsed = z.object({
    hours: num("الساعات غير صحيحة", 16, true),
    minutes: num("الدقائق غير صحيحة", 59, true),
    date: date(),
    note: text(300),
  }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const total = (parsed.data.hours ?? 0) * 60 + (parsed.data.minutes ?? 0);
  if (total < 1) return { error: "يرجى إدخال المدة" };
  if (total > MAX_DAY_MIN) return { error: "المدة أطول من المسموح لليوم الواحد" };
  if (parsed.data.date > riyadhToday()) return { error: "لا يمكن تسجيل وقت بتاريخ مستقبلي" };
  await db.txTimeLog.create({ data: { transactionId: tx.id, userId: user.id, date: parsed.data.date, minutes: total, note: parsed.data.note } });
  revalidatePath(href(tx.id));
  return { success: "سُجّل الوقت" };
}

export async function startTimer(fd: FormData) {
  const { user, tx } = await visibleTx(String(fd.get("id")), "VIEW");
  if (!tx) return;
  if (!can(user, "requests", "EDIT") && !tx.participants.some((p) => p.userId === user.id)) return;
  // مؤقت واحد يعمل للموظف: يُوقف أي مؤقت سابق ويُحتسب
  await stopRunning(user.id);
  await db.txTimeLog.create({ data: { transactionId: tx.id, userId: user.id, date: riyadhToday(), startedAt: new Date() } });
  revalidatePath(href(tx.id));
}

async function stopRunning(userId: string) {
  const running = await db.txTimeLog.findMany({ where: { userId, minutes: null, startedAt: { not: null } } });
  for (const r of running) {
    const min = Math.min(MAX_DAY_MIN, Math.max(1, Math.round((Date.now() - r.startedAt!.getTime()) / 60000)));
    await db.txTimeLog.update({ where: { id: r.id }, data: { minutes: min } });
    revalidatePath(href(r.transactionId));
  }
}

export async function stopTimer() {
  const user = await requireSection("requests");
  await stopRunning(user.id);
}

export async function deleteTime(fd: FormData) {
  const user = await requireSection("requests");
  const t = await db.txTimeLog.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t || (t.userId !== user.id && !can(user, "requests", "MANAGE"))) return;
  await db.txTimeLog.delete({ where: { id: t.id } });
  revalidatePath(href(t.transactionId));
}
