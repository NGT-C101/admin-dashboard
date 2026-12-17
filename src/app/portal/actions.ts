"use server";

// إجراءات بوابة العميل (بلا تسجيل دخول، بالرمز السري للبوابة): رفع وثيقة مجدّدة، ورسالة لفريقنا
import { localizeResult } from "@/lib/portal-i18n";
import type { DocType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS, parseDateKey } from "@/lib/time";

const BAD = "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.";
const UPLOAD_DAILY = 10, MESSAGE_DAILY = 15;

// مسؤول العميل، أو مديرو قسم العملاء إن لم يُحدَّد
async function recipients(accountManagerId: string | null) {
  return accountManagerId ? [accountManagerId] : await sectionUsers("clients", "MANAGE");
}

// وثيقة نظامية محدّثة من العميل (سجل تجاري مجدد، رخصة بلدية…) تُضاف لملف المنشأة بعلامة «يُرجى التحقق»
async function portalUploadDocImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: BAD };
  const company = client.companies.find((c) => c.id === String(fd.get("companyId") ?? ""));
  if (!company) return { error: "يرجى اختيار المنشأة" };
  const recent = await db.document.count({ where: { companyId: { in: client.companies.map((c) => c.id) }, title: { startsWith: "مرفوع من العميل عبر البوابة" }, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= UPLOAD_DAILY) return { error: "تم بلوغ الحد اليومي لرفع الوثائق. يرجى المحاولة غداً أو التواصل معنا." };
  const raw = String(fd.get("docType") ?? "");
  const type: DocType = (docTypesFor("company") as string[]).includes(raw) ? (raw as DocType) : "OTHER";
  const exp = String(fd.get("expiresAt") ?? "");
  if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) return { error: "تاريخ الانتهاء غير صحيح" };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار الملف" };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "يُقبل ملف PDF أو صورة (JPG / PNG / WEBP) فقط" };
  const to = await recipients(client.accountManagerId);
  const owner = to[0];
  if (!owner) return { error: "تعذّر الاستلام حالياً — يرجى التواصل معنا مباشرة" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 200);
  const key = await saveFile(buf, kind.ext);
  try {
    await db.document.create({
      data: {
        companyId: company.id, type, fileName: file.name.replace(/[\\/]/g, "_").slice(0, 200) || `document.${kind.ext}`,
        mimeType: kind.mime, size: buf.length, storageKey: key, uploadedById: owner,
        title: `مرفوع من العميل عبر البوابة — يُرجى التحقق${note ? `: ${note}` : ""}`,
        expiresAt: exp ? parseDateKey(exp) : null,
      },
    });
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  await notify({
    to, actorId: null, kind: "CLIENT", href: `/clients/companies/${company.id}?tab=documents`,
    title: `رفع العميل وثيقة عبر البوابة — ${company.name}`, body: `${DOC_TYPE_LABELS[type]}${exp ? ` تنتهي ${exp}` : ""} — راجعها وحدّث بيانات الترخيص`,
  });
  revalidatePath(portalHref(token, "/licenses"));
  return { success: "تم استلام الوثيقة، وسيراجعها فريقنا ويحدّث بيانات منشأتكم. شكراً لكم." };
}

// رسالة من العميل لفريقنا (تظهر في ملف العميل ويُشعَر مسؤوله)
async function portalSendMessageImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: BAD };
  const body = String(fd.get("body") ?? "").trim().slice(0, 2000);
  const contactName = String(fd.get("contactName") ?? "").trim().slice(0, 100);
  if (body.length < 5) return { error: "يرجى كتابة الرسالة" };
  if (contactName.length < 3) return { error: "يرجى كتابة اسم المرسل" };
  const recent = await db.clientMessage.count({ where: { clientId: client.id, byClient: true, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= MESSAGE_DAILY) return { error: "تم بلوغ الحد اليومي للرسائل. يرجى التواصل معنا هاتفياً." };
  await db.clientMessage.create({ data: { clientId: client.id, byClient: true, body, contactName } });
  await notify({
    to: await recipients(client.accountManagerId), actorId: null, kind: "CLIENT", href: `/clients/directory/${client.id}?tab=portal`,
    title: `رسالة من العميل عبر البوابة — ${client.name}`, body: `${contactName}: ${body}`,
  });
  revalidatePath(portalHref(token, "/messages"));
  return { success: "تم إرسال رسالتكم، وسيرد عليكم فريقنا هنا في أقرب وقت." };
}

export async function portalUploadDoc(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await portalUploadDocImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}

export async function portalSendMessage(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await portalSendMessageImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}
