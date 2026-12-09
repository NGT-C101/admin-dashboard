"use server";

// تفعيل أو إيقاف رابط «تابع معاملتك» للعميل
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { newTrackToken } from "@/lib/track";

export async function enableTrackLink(fd: FormData) {
  await requireSection("requests", "EDIT");
  const id = String(fd.get("id"));
  await db.transaction.update({ where: { id }, data: { trackToken: newTrackToken() } });
  revalidatePath(`/requests/all/${id}`);
}

export async function disableTrackLink(fd: FormData) {
  await requireSection("requests", "EDIT");
  const id = String(fd.get("id"));
  await db.transaction.update({ where: { id }, data: { trackToken: null } });
  revalidatePath(`/requests/all/${id}`);
}
