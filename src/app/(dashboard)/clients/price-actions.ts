"use server";

// الأسعار الخاصة المتفق عليها مع العميل لكل خدمة
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { text } from "@/lib/pr-form";

const schema = z.object({
  clientId: z.string().min(1),
  serviceTypeId: z.string({ message: "يرجى اختيار الخدمة" }).min(1, "يرجى اختيار الخدمة"),
  price: z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "السعر غير صحيح"),
  note: text(200),
});

export async function savePrice(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "MANAGE");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { clientId, serviceTypeId, price, note } = p.data;
  const [c, s] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { id: true } }),
    db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { id: true } }),
  ]);
  if (!c || !s) return { error: "العميل أو الخدمة غير موجودة" };
  await db.clientPrice.upsert({
    where: { clientId_serviceTypeId: { clientId, serviceTypeId } },
    create: { clientId, serviceTypeId, price, note },
    update: { price, note },
  });
  revalidatePath(`/clients/directory/${clientId}`);
  return { success: "تم حفظ السعر الخاص" };
}

export async function deletePrice(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const r = await db.clientPrice.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  await db.clientPrice.delete({ where: { id: r.id } });
  revalidatePath(`/clients/directory/${r.clientId}`);
}
