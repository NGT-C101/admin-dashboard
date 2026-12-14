"use server";

// بطاقات العميل: حفظ وحذف وإظهار بيانات الدخول المشفّرة. الإظهار لمن له «إدارة» العملاء فقط ويُسجَّل.
// هذه البيانات لا تُرسل لفوزي ولا تدخل في التصدير أو الطباعة أو شاشة المكتب.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { open, platformOf, PLATFORMS, seal, vaultReady } from "@/lib/vault";

const REVEALS_PER_HOUR = 40;
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const schema = z.object({
  id: z.string().optional(),
  clientId: z.string().min(1),
  companyId: z.string().optional().transform((v) => v || null),
  platform: z.string().refine((v) => PLATFORMS.some((p) => p.key === v), "اختر المنصة"),
  label: opt(80),
  username: opt(120),
  secret: opt(200),
  phone: z.string().trim().max(20).optional().transform((v) => (v ? v.replace(/[^\d+]/g, "") : null)),
  hint: opt(200),
});

export async function saveCredential(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "MANAGE");
  if (!vaultReady()) return { error: "مفتاح التشفير غير مضبوط على الخادم بعد (VAULT_KEY)" };
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { id, clientId, companyId, platform, label, username, secret, phone, hint } = p.data;
  const pf = platformOf(platform);
  if (platform === "OTHER" && !label) return { error: "اكتب اسم المنصة" };
  if (pf.phoneOnly && secret) return { error: "لا تُحفظ كلمة مرور نفاذ — يُسجَّل الجوال المرتبط فقط" };
  if (companyId && !(await db.company.findFirst({ where: { id: companyId, clientId }, select: { id: true } }))) return { error: "الشركة لا تخص هذا العميل" };

  // الحقول الفارغة عند التعديل تُبقي القيمة المحفوظة كما هي
  const enc = (v: string | null) => (v ? seal(v) : undefined);
  const data = {
    companyId, platform, label: platform === "OTHER" ? label : null, hint,
    usernameEnc: enc(username), secretEnc: pf.phoneOnly ? null : enc(secret), phoneEnc: enc(phone),
  };
  if (id) {
    const r = await db.clientCredential.findFirst({ where: { id, clientId } });
    if (!r) return { error: "البطاقة غير موجودة" };
    await db.clientCredential.update({ where: { id }, data });
  } else {
    if (!username && !secret && !phone) return { error: "أدخل اسم المستخدم أو كلمة المرور أو الجوال المرتبط" };
    await db.clientCredential.create({ data: { ...data, clientId, createdById: user.id } });
  }
  revalidatePath(`/clients/directory/${clientId}`);
  return { success: id ? "تم حفظ البطاقة" : "تمت إضافة البطاقة" };
}

export async function deleteCredential(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const r = await db.clientCredential.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, clientId: true } });
  if (!r) return;
  await db.clientCredential.delete({ where: { id: r.id } });
  revalidatePath(`/clients/directory/${r.clientId}`);
}

const FIELDS = { username: "usernameEnc", secret: "secretEnc", phone: "phoneEnc" } as const;

export async function revealCredential(id: string, field: string): Promise<{ value?: string; error?: string }> {
  const user = await requireSection("clients", "MANAGE");
  if (!(field in FIELDS)) return { error: "حقل غير معروف" };
  const recent = await db.credentialReveal.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= REVEALS_PER_HOUR) return { error: "تجاوزت حد الإظهار لهذه الساعة" };
  const r = await db.clientCredential.findUnique({ where: { id: String(id) } });
  const sealed = r?.[FIELDS[field as keyof typeof FIELDS]];
  if (!r || !sealed) return { error: "لا توجد قيمة محفوظة" };
  const value = open(sealed);
  if (value == null) return { error: "تعذّر فك التشفير — تحقق من مفتاح الخادم" };
  await db.credentialReveal.create({ data: { credentialId: r.id, userId: user.id, field } });
  return { value };
}
