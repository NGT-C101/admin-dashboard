"use server";

// إرسال العميل لإثبات تحويل من بوابة العميل (بلا تسجيل دخول، بالرمز السري للبوابة)
import { localizeResult } from "@/lib/portal-i18n";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { PROOF_DAILY_LIMIT, clientByPortalToken, proofNumber } from "@/lib/portal";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { DAY_MS, parseDateKey, riyadhToday } from "@/lib/time";

async function submitProofImpl(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("token") ?? "");
  const client = await clientByPortalToken(token);
  if (!client) return { error: "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة." };
  const recent = await db.paymentProof.count({ where: { clientId: client.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= PROOF_DAILY_LIMIT) return { error: "تم بلوغ الحد اليومي لإرسال الإثباتات. يرجى المحاولة غداً أو التواصل معنا." };

  const amountRaw = String(fd.get("amount") ?? "").replace(/[,\s٬]/g, "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace("٫", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(amountRaw) || Number(amountRaw) <= 0) return { error: "يرجى كتابة المبلغ المحوَّل بالأرقام (مثال: 1500)" };
  if (Number(amountRaw) > 10_000_000) return { error: "المبلغ غير منطقي — يرجى التحقق" };
  const dateRaw = String(fd.get("paidOn") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) return { error: "يرجى تحديد تاريخ التحويل" };
  const paidOn = parseDateKey(dateRaw), today = riyadhToday();
  if (paidOn > today) return { error: "تاريخ التحويل لا يكون في المستقبل" };
  if (today.getTime() - paidOn.getTime() > 180 * DAY_MS) return { error: "تاريخ التحويل أقدم من 6 أشهر — يرجى التواصل معنا مباشرة" };
  const invoiceId = String(fd.get("invoiceId") ?? "") || null;
  if (invoiceId && !(await db.invoice.findFirst({ where: { id: invoiceId, clientId: client.id, status: "ISSUED", kind: "INVOICE" }, select: { id: true } }))) return { error: "الفاتورة غير صحيحة" };

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى إرفاق صورة الحوالة أو إيصال التحويل" };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "يُقبل ملف PDF أو صورة (JPG / PNG / WEBP) فقط" };
  const text = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max) || null;

  // السجلات تتطلب مستخدماً للرفع: يُنسب لمسؤول حساب العميل أو أول مستخدم في الحسابات
  const accounts = await sectionUsers("accounts", "EDIT");
  const owner = client.accountManagerId ?? accounts[0];
  if (!owner) return { error: "تعذّر الاستلام حالياً — يرجى التواصل معنا مباشرة" };
  const key = await saveFile(buf, kind.ext);
  let proof;
  try {
    proof = await db.paymentProof.create({
      data: {
        clientId: client.id, invoiceId, amount: Number(amountRaw), paidOn, payerName: text("payerName", 120), reference: text("reference", 100), note: text("note", 500),
        documents: { create: { type: "OTHER", title: "إثبات تحويل من العميل", fileName: file.name.replace(/[\\/]/g, "_").slice(0, 200) || `proof.${kind.ext}`, mimeType: kind.mime, size: buf.length, storageKey: key, uploadedById: owner } },
      },
    });
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  await notify({
    to: [...accounts, client.accountManagerId], kind: "ACCOUNTS", href: "/accounts/proofs",
    title: `إثبات تحويل من العميل — ${client.name}`,
    body: `${proofNumber(proof.number)}: ${formatSAR(Number(amountRaw))} بتاريخ ${dateRaw} — راجعه وسجّله`,
  });
  revalidatePath(`/portal/${token}/invoices`);
  revalidatePath(`/portal/${token}`);
  revalidatePath("/accounts/proofs");
  return { success: "تم استلام إثبات التحويل، وسيظهر في حسابكم بعد مراجعته من فريق الحسابات. شكراً لكم." };
}

export async function submitProof(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await submitProofImpl(p, fd)); // ترجمة الرسالة إن اختار العميل الإنجليزية في البوابة
}
