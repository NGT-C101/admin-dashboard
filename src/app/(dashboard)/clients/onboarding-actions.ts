"use server";

// إنهاء استلام العميل الجديد (أو إعادته لقائمة الاستلام)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";

export async function toggleOnboarded(fd: FormData) {
  await requireSection("clients", "EDIT");
  const c = await db.client.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, onboardedAt: true } });
  if (!c) return;
  await db.client.update({ where: { id: c.id }, data: { onboardedAt: c.onboardedAt ? null : new Date() } });
  revalidatePath(`/clients/directory/${c.id}`);
  revalidatePath("/clients/data-quality");
}
