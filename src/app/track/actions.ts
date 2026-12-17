"use server";

// رفع العميل للمستندات وقراره على طلبات الموافقة: من «تابع معاملتك» أو من بوابة العميل (بدون تسجيل دخول، بالرمز السري)
import { localizeResult } from "@/lib/portal-i18n";
import type { DocType, Prisma } from "@prisma/client";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { txNumber } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { validTrackToken } from "@/lib/track";
import { runRules } from "@/lib/tx-rules";

const DAILY_LIMIT = 10;

// المعاملة المقصودة: برمز «تابع معاملتك»، أو برمز بوابة العميل + رقم المعاملة (غير السرية ومن شركاته)
async function txWhere(fd: FormData): Promise<{ where: Prisma.TransactionWhereInput; path: string } | null> {
  const token = String(fd.get("token") ?? "");
  if (validTrackToken(token)) return { where: { trackToken: token }, path: `/track/${token}` };
  const portal = String(fd.get("portal") ?? ""), txId = String(fd.get("txId") ?? "");
  const client = portal && txId ? await portalClient(portal) : null;
  return client ? { where: { id: txId, ...portalTxWhere(client.id) }, path: portalHref(portal, `/tx/${txId}`) } : null;
}

async function clientUploadImpl(_prev: FormState, fd: FormData): Promise<FormState> {
  const k = await txWhere(fd);
  const tx = k ? await db.transaction.findFirst({
    where: k.where,
    select: { id: true, number: true, title: true, companyId: true, confidential: true, assigneeId: true, createdById: true, stage: { select: { kind: true } }, participants: { select: { userId: true } } },
  }) : null;
  if (!tx) return { error: "الرابط غير صالح أو أُوقف" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة منتهية ولا تقبل مستندات جديدة. يسعدنا تواصلكم معنا مباشرة." };
  const recent = await db.transactionEvent.count({ where: { transactionId: tx.id, byClient: true, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= DAILY_LIMIT) return { error: "تم بلوغ الحد اليومي لرفع المستندات. يرجى المحاولة غداً أو التواصل معنا." };

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار الملف" };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "يُقبل ملف PDF أو صورة (JPG / PNG / WEBP) فقط" };
  const raw = String(fd.get("docType") ?? "");
  const type: DocType = (docTypesFor("company") as string[]).includes(raw) ? (raw as DocType) : "OTHER";
  const note = String(fd.get("note") ?? "").trim().slice(0, 300);
  const owner = tx.assigneeId ?? tx.createdById; // السجلات تتطلب مستخدماً: تُنسب للمسؤول مع علامة «من العميل»
  const name = file.name.replace(/[\\/]/g, "_").slice(0, 200) || `document.${kind.ext}`;

  const key = await saveFile(buf, kind.ext);
  try {
    await db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: owner, byClient: true, external: true,
        note: `رفع العميل مستند «${DOC_TYPE_LABELS[type]}» عبر ${k!.path.startsWith("/portal") ? "بوابة العميل" : "رابط المتابعة"}${note ? `\n${note}` : ""}`,
        attachments: {
          create: {
            type, fileName: name, mimeType: kind.mime, size: buf.length, storageKey: key, uploadedById: owner,
            // المستندات النظامية تُضاف لملف الشركة لتُحتسب ضمن المستندات المطلوبة للخدمة
            ...(type !== "OTHER" && !tx.confidential ? { companyId: tx.companyId } : {}),
            title: "مرفوع من العميل عبر رابط المتابعة — يُرجى التحقق",
          },
        },
      },
    });
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], kind: "TRANSACTION", href: `/requests/all/${tx.id}`,
    title: `رفع العميل مستنداً على المعاملة ${txNumber(tx.number)}`, body: `${DOC_TYPE_LABELS[type]} — ${tx.title}`,
  });
  await runRules(db, "CLIENT_UPLOAD", tx.id);
  revalidatePath(k!.path);
  return { success: "تم استلام المستند، شكراً لكم. سيراجعه فريقنا ويواصل العمل على معاملتكم." };
}

// قرار العميل على طلب موافقة إلكترونية (بالاسم وإقرار الموافقة، مع حفظ الوقت وعنوان IP)
async function clientDecideApprovalImpl(_prev: FormState, fd: FormData): Promise<FormState> {
  const k = await txWhere(fd);
  const a = k ? await db.txApproval.findFirst({
    where: { id: String(fd.get("approvalId") ?? ""), transaction: k.where },
    include: { transaction: { select: { id: true, number: true, assigneeId: true, participants: { select: { userId: true } } } } },
  }) : null;
  if (!a) return { error: "الطلب غير موجود أو الرابط غير صالح" };
  if (a.status !== "PENDING") return { error: "تم البت في هذا الطلب مسبقاً" };
  const approve = fd.get("decision") === "approve";
  const name = String(fd.get("clientName") ?? "").trim().slice(0, 100);
  const note = String(fd.get("clientNote") ?? "").trim().slice(0, 500) || null;
  if (name.length < 3) return { error: "يرجى كتابة الاسم الكامل لمن يتخذ القرار" };
  if (approve && fd.get("agree") !== "on") return { error: "يرجى تأكيد الإقرار بالموافقة" };
  if (!approve && !note) return { error: "يرجى توضيح سبب عدم الموافقة ليتواصل معكم فريقنا" };
  const { headers } = await import("next/headers");
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
  const owner = a.transaction.assigneeId ?? a.requestedById;
  // تحديث مشروط: لا يُسجَّل قراران على الطلب نفسه
  const done = await db.txApproval.updateMany({
    where: { id: a.id, status: "PENDING" },
    data: { status: approve ? "APPROVED" : "REJECTED", clientName: name, clientNote: note, ip, decidedAt: new Date() },
  });
  if (!done.count) return { error: "تم البت في هذا الطلب مسبقاً" };
  await db.transactionEvent.create({
    data: {
      transactionId: a.transactionId, userId: owner, byClient: true, external: true,
      note: `${approve ? "✅ وافق العميل إلكترونياً" : "❌ لم يوافق العميل"} على: ${a.title}\nبواسطة: ${name}${note ? `\n${note}` : ""}`,
    },
  });
  await notify({
    to: [owner, a.requestedById, ...a.transaction.participants.map((p) => p.userId)], kind: "TRANSACTION", href: `/requests/all/${a.transactionId}`,
    title: `${approve ? "وافق" : "لم يوافق"} العميل على «${a.title}» — ${txNumber(a.transaction.number)}`, body: note ?? `بواسطة ${name}`,
  });
  await runRules(db, "CLIENT_DECISION", a.transactionId);
  revalidatePath(k!.path);
  revalidatePath(`/requests/all/${a.transactionId}`);
  return { success: approve ? "شكراً لكم، تم تسجيل موافقتكم وسيواصل فريقنا العمل." : "تم تسجيل ردكم، وسيتواصل معكم فريقنا قريباً." };
}

export async function clientUpload(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await clientUploadImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}

export async function clientDecideApproval(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await clientDecideApprovalImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}
