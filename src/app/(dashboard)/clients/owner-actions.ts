"use server";

// الشركاء والملاك وهيكل الملكية للشركة
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { CURRENCIES } from "@/lib/clients";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";

const num = (max: number, msg: string) => z.preprocess((v) => (v == null || String(v).replace(/[,\s%]/g, "") === "" ? null : Number(String(v).replace(/[,\s%]/g, ""))),
  z.number({ error: msg }).min(0, msg).max(max, msg).nullable());

const schema = z.object({
  id: z.string().optional(),
  companyId: z.string().min(1),
  name: z.string().trim().min(2, "يرجى إدخال اسم الشريك").max(160),
  kind: z.enum(["PERSON", "COMPANY"]),
  country: z.string().trim().max(60).optional().transform((v) => v || null),
  share: num(100, "نسبة الملكية بين 0 و100").refine((v) => v != null, "يرجى إدخال نسبة الملكية"),
  isParent: z.string().optional().transform((v) => v === "on"),
  capital: num(1e15, "رأس مال الشركة الأم رقم موجب"),
  currency: z.string().refine((v) => v in CURRENCIES, "عملة غير معروفة").default("SAR"),
  notes: z.string().trim().max(500).optional().transform((v) => v || null),
});

async function back(companyId: string) {
  const c = await db.company.findUnique({ where: { id: companyId }, select: { clientId: true } });
  revalidatePath(`/clients/companies/${companyId}`);
  if (c) revalidatePath(`/clients/directory/${c.clientId}`);
}

export async function saveOwner(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { id, companyId, ...d } = p.data;
  const company = await db.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) return { error: "الشركة غير موجودة" };
  if (d.isParent && d.kind !== "COMPANY") return { error: "الشركة الأم يجب أن تكون من نوع «شركة»" };
  const others = await db.companyOwner.findMany({ where: { companyId, NOT: id ? { id } : undefined }, select: { share: true, isParent: true } });
  const total = others.reduce((s, o) => s + Number(o.share), 0) + (d.share ?? 0);
  if (total > 100.001) return { error: `مجموع نسب الملكية سيصبح ${Math.round(total * 100) / 100}% — لا يتجاوز 100%` };
  if (d.isParent && others.some((o) => o.isParent)) return { error: "يوجد شركة أم مسجّلة لهذه الشركة" };
  const data = { ...d, share: d.share!, capital: d.isParent ? d.capital : null };
  if (id) {
    const r = await db.companyOwner.findFirst({ where: { id, companyId } });
    if (!r) return { error: "الشريك غير موجود" };
    await db.companyOwner.update({ where: { id }, data });
  } else await db.companyOwner.create({ data: { ...data, companyId, order: others.length } });
  await back(companyId);
  return { success: id ? "تم حفظ بيانات الشريك" : "تمت إضافة الشريك" };
}

export async function deleteOwner(fd: FormData) {
  await requireSection("clients", "EDIT");
  const r = await db.companyOwner.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  await db.companyOwner.delete({ where: { id: r.id } });
  await back(r.companyId);
}
