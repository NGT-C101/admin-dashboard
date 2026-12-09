"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalMoney, optionalText } from "@/lib/forms";

const schema = z
  .object({
    clientId: z.string().min(1, "يرجى اختيار العميل"),
    companyId: optionalText,
    title: z.string().trim().min(3, "يرجى إدخال عنوان العقد"),
    type: z.enum(["ONE_TIME", "MONTHLY", "ANNUAL"]),
    value: optionalMoney,
    monthlyQuota: z.string().optional().transform((v, ctx) => {
      if (!v?.trim()) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 10000) { ctx.addIssue({ code: "custom", message: "عدد المعاملات الشهرية غير صحيح" }); return z.NEVER; }
      return n;
    }),
    startDate: z.string().min(1, "يرجى تحديد تاريخ البداية").transform((v) => new Date(v)),
    endDate: optionalText.transform((v) => (v ? new Date(v) : null)),
    autoRenew: z.string().optional().transform((v) => v === "on"),
    terms: optionalText,
  })
  .refine((d) => !d.endDate || d.endDate > d.startDate, { message: "يجب أن يكون تاريخ النهاية بعد تاريخ البداية" })
  .transform((d) => ({ ...d, monthlyQuota: d.type === "MONTHLY" ? d.monthlyQuota : null }));

async function check(d: z.infer<typeof schema>) {
  if (!d.companyId) return null;
  const co = await db.company.findUnique({ where: { id: d.companyId } });
  return !co || co.clientId !== d.clientId ? "الشركة لا تتبع هذا العميل" : null;
}

function revalidateAll(id: string, clientId: string, companyId?: string | null) {
  revalidatePath(`/clients/contracts/${id}`);
  revalidatePath("/clients/contracts");
  revalidatePath(`/clients/directory/${clientId}`);
  if (companyId) revalidatePath(`/clients/companies/${companyId}`);
  revalidatePath("/clients/alerts");
}

export async function createContract(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const err = await check(parsed.data);
  if (err) return { error: err };
  // من قالب: نسخة من نص القالب + الخدمات كلها مختارة، ونهاية افتراضية بعد 12 شهراً
  const t = formData.get("templateId") ? await db.contractTemplate.findUnique({ where: { id: String(formData.get("templateId")) } }) : null;
  let endDate = parsed.data.endDate;
  if (t && !endDate) {
    endDate = new Date(parsed.data.startDate);
    endDate.setUTCMonth(endDate.getUTCMonth() + 12);
  }
  const c = await db.contract.create({
    data: {
      ...parsed.data, endDate, createdById: user.id,
      ...(t && { templateId: t.id, content: { title: t.title, preamble: t.preamble, clauses: t.clauses as object }, vars: { services: t.services } }),
    },
  });
  redirect(`/clients/contracts/${c.id}`);
}

export async function updateContract(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const id = String(formData.get("id"));
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const err = await check(parsed.data);
  if (err) return { error: err };
  await db.contract.update({ where: { id }, data: parsed.data });
  revalidateAll(id, parsed.data.clientId, parsed.data.companyId);
  return { success: "تم حفظ التعديلات" };
}

// تجديد: بيمد تاريخ النهاية مدة جديدة (شهر للباقة الشهرية، سنة للسنوي)
export async function renewContract(formData: FormData) {
  await requireSection("clients", "MANAGE");
  const c = await db.contract.findUnique({ where: { id: String(formData.get("id")) } });
  if (!c || !c.endDate || c.cancelledAt) return;
  const end = new Date(c.endDate);
  if (c.type === "MONTHLY") end.setMonth(end.getMonth() + 1);
  else end.setFullYear(end.getFullYear() + 1);
  await db.contract.update({ where: { id: c.id }, data: { endDate: end } });
  revalidateAll(c.id, c.clientId, c.companyId);
}

export async function toggleCancelContract(formData: FormData) {
  await requireSection("clients", "MANAGE");
  const c = await db.contract.findUnique({ where: { id: String(formData.get("id")) } });
  if (!c) return;
  await db.contract.update({ where: { id: c.id }, data: { cancelledAt: c.cancelledAt ? null : new Date() } });
  revalidateAll(c.id, c.clientId, c.companyId);
}
