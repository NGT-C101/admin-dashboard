"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalDate, optionalMoney, optionalText } from "@/lib/forms";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { checkPackageAfterTx } from "@/lib/client-service";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { awaitingAcceptance, canSeeTx, isParticipant, pickAssignee } from "@/lib/transactions";
import { resumeData, serviceDefaults, stageBlock } from "@/lib/tx-workflow";
import { logTxChanges } from "@/lib/tx-changes";
import { runRules } from "@/lib/tx-rules";
import { newTrackToken } from "@/lib/track";
import { nextTxNumber } from "@/lib/tx-number";
import { overdueNewWorkAlert } from "@/lib/client-overdue";
import { applyServiceHandoffs } from "@/lib/handoffs";
import { serviceFeeDefaults } from "@/lib/gov-library";

const MAX_COMMENT_FILES = 3;

const txSchema = z.object({
  companyId: z.string().min(1, "يرجى اختيار الشركة"),
  title: z.string().trim().min(3, "يرجى إدخال عنوان واضح للمعاملة"),
  description: optionalText,
  serviceTypeId: optionalText,
  govEntityId: optionalText,
  platformRef: optionalText,
  fee: optionalMoney,
  govFees: optionalMoney,
  dueDate: optionalDate,
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  confidential: z.string().optional().transform((v) => v === "on"),
});

export async function createTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const raw = Object.fromEntries(formData);
  // عنوان فارغ مع خدمة مختارة: اسم الخدمة هو العنوان (فتح أسرع)
  if (!String(raw.title ?? "").trim() && raw.serviceTypeId) {
    const svc = await db.serviceType.findUnique({ where: { id: String(raw.serviceTypeId) }, select: { name: true } });
    if (svc) raw.title = svc.name;
  }
  const parsed = txSchema.safeParse(raw);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const firstStage = await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } });
  if (!firstStage) return { error: "لا توجد مراحل معرّفة — يرجى إضافة المراحل من الإعدادات أولاً" };

  // المسؤول: موظف محدد، أو توزيع تلقائي، أو بدون مسؤول
  const choice = String(formData.get("assigneeId") ?? "auto");
  let assignee: { id: string; name: string; reason?: string } | null = null;
  let auto = false;
  if (choice === "auto") {
    assignee = await pickAssignee(db, parsed.data.serviceTypeId);
    auto = !!assignee;
  } else if (choice) {
    assignee = await db.user.findFirst({ where: { id: choice, active: true }, select: { id: true, name: true } });
    if (!assignee) return { error: "الموظف المختار غير موجود" };
  }

  // معاملة ناشئة من عامل (تجديد إقامة) أو التزام نظامي أو صفقة — نربطها بشرط أن تكون لنفس الشركة/العميل
  const link = async () => {
    const workerId = String(formData.get("workerId") ?? "") || null;
    const complianceId = String(formData.get("complianceId") ?? "") || null;
    const w = workerId ? await db.companyWorker.findFirst({ where: { id: workerId, companyId: parsed.data.companyId }, select: { id: true } }) : null;
    const c = complianceId ? await db.companyCompliance.findFirst({ where: { id: complianceId, companyId: parsed.data.companyId }, select: { id: true } }) : null;
    return { workerId: w?.id ?? null, complianceId: c?.id ?? null };
  };
  // القالب: خطواته الخاصة تحل محل خطوات الخدمة، ويُحتسب استخدامه
  const tpl = formData.get("templateId") ? await db.txTemplate.findUnique({ where: { id: String(formData.get("templateId")) }, select: { id: true, steps: true } }) : null;
  const defaults = await serviceDefaults(db, parsed.data.serviceTypeId, parsed.data.dueDate, parsed.data.companyId); // المدة المعيارية وخطوات العمل
  if (tpl?.steps.length) defaults.steps = { create: tpl.steps.map((title, order) => ({ title, order, description: null, days: null })) };
  const tx = await db.transaction.create({
    data: {
      number: await nextTxNumber(),
      ...parsed.data,
      ...defaults,
      ...(await serviceFeeDefaults(db, parsed.data.serviceTypeId, parsed.data)), // الأتعاب والرسوم المعتادة من مكتبة الإجراءات لو تُركت فارغة
      ...(await link()),
      assigneeId: assignee?.id ?? null,
      stageId: firstStage.id,
      createdById: user.id,
      events: {
        create: [
          { stageId: firstStage.id, note: "تم إنشاء المعاملة", userId: user.id },
          ...(assignee ? [{
            type: "ASSIGN" as const, userId: user.id, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000), // بعد حدث الإنشاء في السجل
            note: auto ? `أُسندت تلقائياً إلى ${assignee.name} (${assignee.reason ?? "الأقل انشغالاً"})` : `أُسندت إلى ${assignee.name}`,
          }] : []),
        ],
      },
    },
  });
  if (assignee) {
    await notify({
      to: [assignee.id], actorId: user.id, kind: "TRANSACTION", href: `/requests/all/${tx.id}`,
      title: `أُسندت إليك المعاملة ${txNumber(tx.number)} — بانتظار استلامك`, body: tx.title,
    });
  }
  if (tpl) await db.txTemplate.update({ where: { id: tpl.id }, data: { useCount: { increment: 1 } } });
  await applyServiceHandoffs(tx, user); // طلبات داخلية تلقائية لإدارات أخرى من قالب الخدمة
  await checkPackageAfterTx(tx.companyId, user.id);
  const dealId = String(formData.get("dealId") ?? "");
  if (dealId) {
    const company = await db.company.findUnique({ where: { id: tx.companyId }, select: { clientId: true } });
    await db.deal.updateMany({ where: { id: dealId, clientId: company?.clientId, transactionId: null }, data: { transactionId: tx.id } });
  }
  // طلب خدمة إلكتروني من العميل: يُغلق محوّلاً وتنتقل مرفقاته إلى المعاملة
  const intakeId = String(formData.get("intakeId") ?? "");
  if (intakeId) {
    const company = await db.company.findUnique({ where: { id: tx.companyId }, select: { clientId: true } });
    const done = await db.txIntake.updateMany({
      where: { id: intakeId, clientId: company?.clientId, status: "NEW" },
      data: { status: "CONVERTED", transactionId: tx.id, handledByName: user.name, handledAt: new Date() },
    });
    if (done.count) {
      // رابط «تابع معاملتك» جاهز ليظهر للعميل في صفحة طلباته
      if (!tx.trackToken) await db.transaction.update({ where: { id: tx.id }, data: { trackToken: newTrackToken() } });
      const docs = await db.document.findMany({ where: { intakeId }, select: { id: true } });
      await db.transactionEvent.create({
        data: {
          transactionId: tx.id, userId: user.id, byClient: true, note: "أُنشئت من طلب خدمة إلكتروني قدّمه العميل",
          attachments: { connect: docs.map((d) => ({ id: d.id })) },
        },
      });
    }
  }
  await runRules(db, "CREATED", tx.id);
  const owner = await db.company.findUnique({ where: { id: tx.companyId }, select: { clientId: true } });
  if (owner) await overdueNewWorkAlert(owner.clientId, `فُتحت المعاملة ${txNumber(tx.number)}`, `/requests/all/${tx.id}`, user.id);
  redirect(`/requests/all/${tx.id}`);
}

export async function updateTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const id = String(formData.get("id"));
  const parsed = txSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const tx = await db.transaction.findUnique({
    where: { id }, include: { participants: { select: { userId: true } }, _count: { select: { steps: true } } },
  });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  // عند تحديد الخدمة لأول مرة أو تغييرها: تُنسخ خطوات عملها إن لم تكن للمعاملة خطوات
  if (parsed.data.serviceTypeId && parsed.data.serviceTypeId !== tx.serviceTypeId && tx._count.steps === 0) {
    const { steps, sequentialSteps } = await serviceDefaults(db, parsed.data.serviceTypeId, new Date());
    if (steps) {
      await db.txStep.createMany({ data: steps.create.map((x) => ({ ...x, transactionId: id })) });
      await db.transaction.update({ where: { id }, data: { sequentialSteps: !!sequentialSteps } });
    }
  }
  // الموعد المستهدف يتغيّر بطلب تأجيل، إلا لصاحب الإدارة الكاملة
  const { dueDate, ...data } = parsed.data;
  const next = can(user, "requests", "MANAGE") ? { ...data, dueDate } : data;
  await db.transaction.update({ where: { id }, data: next });
  await logTxChanges(db, id, user.id, tx, next);
  revalidatePath(`/requests/all/${id}`);
  return { success: "تم حفظ التعديلات" };
}

// تغيير المرحلة و/أو إضافة تعليق (داخلي أو خارجي للعميل) مع مرفقات اختيارية في سجل المتابعة
// التعليق متاح لصاحب صلاحية التعديل وللزملاء المشاركين في المعاملة، وتغيير المرحلة لصاحب صلاحية التعديل
export async function addTransactionEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("requests");
  const id = String(formData.get("id"));
  const stageId = String(formData.get("stageId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const external = formData.get("external") === "on";

  const tx = await db.transaction.findUnique({
    where: { id },
    include: { stage: { select: { kind: true } }, participants: { select: { userId: true } } },
  });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  const edit = can(user, "requests", "EDIT");
  if (!edit && !isParticipant(user.id, tx)) return { error: "ليست لديك صلاحية التعليق على هذه المعاملة" };
  const stageChanged = edit && stageId !== "" && stageId !== tx.stageId;
  const newStage = stageChanged ? await db.stage.findUnique({ where: { id: stageId }, select: { name: true, kind: true, requirePlatformRef: true, requireOutput: true, requireReview: true, requireChecklist: true } }) : null;

  // المرفقات: حتى 3 ملفات PDF أو صور، بإجمالي 10 ميجابايت
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_COMMENT_FILES) return { error: `الحد الأقصى ${MAX_COMMENT_FILES} مرفقات للتعليق الواحد` };
  if (files.reduce((n, f) => n + f.size, 0) > MAX_FILE_BYTES) return { error: "إجمالي حجم المرفقات يتجاوز 10 ميجابايت" };
  const uploads: { buf: Buffer; name: string; ext: string; mime: string }[] = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return { error: `نوع الملف «${f.name}» غير مدعوم. الأنواع المسموح بها: PDF أو صورة (JPG / PNG / WEBP)` };
    uploads.push({ buf, name: f.name.slice(0, 200) || `attachment.${kind.ext}`, ext: kind.ext, mime: kind.mime });
  }

  if (!stageChanged && !note && uploads.length === 0) return { error: "يرجى تغيير المرحلة أو كتابة تعليق" };
  if (external && !note) return { error: "يرجى كتابة نص التعليق الموجّه للعميل" };
  if (stageChanged && awaitingAcceptance(tx)) {
    return { error: "لا يمكن تغيير المرحلة قبل أن يستلم الموظف المسؤول المعاملة بتعهد" };
  }
  if (stageChanged && !newStage) return { error: "مرحلة غير صحيحة" };
  if (stageChanged) {
    const block = await stageBlock(db, tx, newStage!);
    if (block) return { error: block };
  }
  // نقل المرحلة يعني استئناف العمل إن كانت بانتظار العميل
  const resumed = stageChanged ? resumeData(tx) : null;

  const keys: string[] = [];
  try {
    for (const u of uploads) keys.push(await saveFile(u.buf, u.ext));
    await db.$transaction([
      ...(stageChanged ? [db.transaction.update({ where: { id }, data: { stageId, stageChangedAt: new Date(), ...resumed?.data } })] : []),
      db.transactionEvent.create({
        data: {
          transactionId: id, stageId: stageChanged ? stageId : null, note: note || null, external, userId: user.id,
          attachments: {
            create: uploads.map((u, i) => ({
              type: "OTHER" as const, fileName: u.name, mimeType: u.mime, size: u.buf.length, storageKey: keys[i], uploadedById: user.id,
            })),
          },
        },
      }),
    ]);
  } catch (e) {
    await Promise.all(keys.map((k) => deleteStoredFile(k).catch(() => {})));
    throw e;
  }

  if (stageChanged) await runRules(db, "STAGE_CHANGED", id);
  // إشعار المسؤول والزملاء المشاركين عندما يحدّثها شخص آخر
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: `/requests/all/${id}`,
    title: stageChanged
      ? `نقل ${user.name} المعاملة ${txNumber(tx.number)} إلى مرحلة «${newStage!.name}»`
      : `${external ? "تعليق خارجي" : "تعليق"} جديد من ${user.name} على المعاملة ${txNumber(tx.number)}`,
    body: note || (uploads.length ? `أرفق ${uploads.length === 1 ? "ملفاً" : `${uploads.length} ملفات`}` : tx.title),
  });
  revalidatePath(`/requests/all/${id}`);
  return { done: newStage?.kind === "DONE", success: stageChanged ? "تم تحديث المرحلة" : external ? "تمت إضافة التعليق الخارجي" : "تمت إضافة التعليق" };
}

// تعديل سريع من الجدول (نقرتين على الخلية): العنوان أو الأولوية فقط، بنفس الصلاحيات وسجل التعديلات
export async function inlineUpdateTx(id: string, field: "title" | "priority", value: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({ where: { id }, include: { participants: { select: { userId: true } } } });
  if (!tx || !canSeeTx(user, tx)) return { ok: false, error: "المعاملة غير موجودة" };
  let next: { title: string } | { priority: "NORMAL" | "HIGH" | "URGENT" };
  if (field === "title") {
    const v = value.trim().slice(0, 200);
    if (v.length < 3) return { ok: false, error: "يرجى إدخال عنوان واضح للمعاملة" };
    next = { title: v };
  } else {
    if (!["NORMAL", "HIGH", "URGENT"].includes(value)) return { ok: false, error: "قيمة غير صحيحة" };
    next = { priority: value as "NORMAL" | "HIGH" | "URGENT" };
  }
  await db.transaction.update({ where: { id }, data: next });
  await logTxChanges(db, id, user.id, tx, next);
  revalidatePath("/requests/all");
  revalidatePath(`/requests/all/${id}`);
  return { ok: true };
}
