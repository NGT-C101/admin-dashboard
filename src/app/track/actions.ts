"use server";

// رفع العميل للمستندات من صفحة «تابع معاملتك» العامة (بدون تسجيل دخول، بالرمز السري للرابط)
import type { DocType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { txNumber } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS } from "@/lib/time";
import { validTrackToken } from "@/lib/track";

const DAILY_LIMIT = 10;

export async function clientUpload(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("token") ?? "");
  const tx = validTrackToken(token) ? await db.transaction.findUnique({
    where: { trackToken: token },
    select: { id: true, number: true, title: true, companyId: true, assigneeId: true, createdById: true, stage: { select: { kind: true } }, participants: { select: { userId: true } } },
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
        note: `رفع العميل مستند «${DOC_TYPE_LABELS[type]}» عبر رابط المتابعة${note ? `\n${note}` : ""}`,
        attachments: {
          create: {
            type, fileName: name, mimeType: kind.mime, size: buf.length, storageKey: key, uploadedById: owner,
            // المستندات النظامية تُضاف لملف الشركة لتُحتسب ضمن المستندات المطلوبة للخدمة
            ...(type !== "OTHER" ? { companyId: tx.companyId } : {}),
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
  revalidatePath(`/track/${token}`);
  return { success: "تم استلام المستند، شكراً لكم. سيراجعه فريقنا ويواصل العمل على معاملتكم." };
}
