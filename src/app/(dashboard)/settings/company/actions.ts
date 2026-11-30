"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getCompanyProfile, saveCompanyProfile } from "@/lib/company";
import { audit } from "@/lib/audit";
import { deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { type FormState, firstError } from "@/lib/forms";
import { isValidSaudiIban, normalizeIban } from "@/lib/hr";

const text = z.string().trim().default("");
const schema = z.object({
  legalName: z.string().trim().min(3, "يرجى إدخال الاسم القانوني للمنشأة كما في شهادة التسجيل الضريبي"),
  vatNumber: z.string().trim().regex(/^3\d{13}3$/, "يجب أن يتكون الرقم الضريبي من 15 رقماً ويبدأ وينتهي بـ 3"),
  crNumber: z.string().trim().regex(/^\d{10}$/, "يجب أن يتكون الرقم الموحد للسجل التجاري من 10 أرقام"),
  address: z.string().trim().min(5, "يرجى إدخال العنوان الوطني للمنشأة"),
  phone: text,
  email: z.string().trim().refine((v) => v === "" || /^\S+@\S+\.\S+$/.test(v), "البريد الإلكتروني غير صحيح").default(""),
  bankName: text,
  iban: z.string().trim().default("").refine((v) => v === "" || isValidSaudiIban(v), "رقم الآيبان غير صحيح").transform((v) => (v ? normalizeIban(v) : "")),
  quoteValidityDays: z.coerce.number().int("يرجى إدخال عدد أيام صحيح").min(1, "أقل صلاحية يوم واحد").max(90, "أقصى صلاحية 90 يوماً"),
  quoteTerms: text,
  contractName: text, city: text, repName: text, repTitle: text,
});

export async function saveCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  // صور التوقيع والختم تُحفظ بإجراء منفصل ولا تُمسح هنا
  const current = await getCompanyProfile();
  await saveCompanyProfile({ ...current, ...parsed.data });
  revalidatePath("/settings/company");
  return { success: "تم حفظ بيانات المنشأة" };
}

// صورة توقيع ممثل المنشأة أو ختمها (تظهر في العقود المعتمدة)
export async function uploadCompanyImage(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const kind = fd.get("kind") === "stamp" ? "stamp" : "signature";
  const file = fd.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار صورة" };
  if (file.size > 2 * 1024 * 1024) return { error: "حجم الصورة كبير (الحد 2 ميجا)" };
  const buf = Buffer.from(await file.arrayBuffer());
  const t = detectType(buf);
  if (!t || t.mime === "application/pdf") return { error: "يرجى اختيار صورة PNG أو JPG (يُفضّل PNG بخلفية شفافة)" };
  const key = await saveFile(buf, t.ext);
  const p = await getCompanyProfile();
  const old = kind === "stamp" ? p.stampKey : p.signatureKey;
  await saveCompanyProfile({ ...p, ...(kind === "stamp" ? { stampKey: key } : { signatureKey: key }) });
  if (old) await deleteStoredFile(old).catch(() => {});
  await audit({ action: "UPDATE", model: "AppMeta", note: kind === "stamp" ? "تغيير ختم المنشأة" : "تغيير توقيع ممثل المنشأة" });
  revalidatePath("/settings/company");
  return { success: "تم حفظ الصورة" };
}

export async function removeCompanyImage(fd: FormData) {
  await requireAdmin();
  const kind = fd.get("kind") === "stamp" ? "stamp" : "signature";
  const p = await getCompanyProfile();
  const old = kind === "stamp" ? p.stampKey : p.signatureKey;
  if (!old) return;
  await saveCompanyProfile({ ...p, ...(kind === "stamp" ? { stampKey: "" } : { signatureKey: "" }) });
  await deleteStoredFile(old).catch(() => {});
  revalidatePath("/settings/company");
}
