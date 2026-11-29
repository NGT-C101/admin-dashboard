"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { deleteStoredFile, detectType, saveFile } from "@/lib/storage";

async function readImage(fd: FormData) {
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار صورة" };
  if (file.size > 3 * 1024 * 1024) return { error: "حجم الصورة كبير جداً" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind || kind.mime === "application/pdf") return { error: "يرجى اختيار صورة (PNG أو JPG أو WEBP)" };
  return { key: await saveFile(buf, kind.ext) };
}
const refresh = () => {
  revalidatePath("/clients/directory");
  revalidatePath("/clients/companies");
};

// شعار العميل
export async function uploadClientLogo(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const id = String(fd.get("id"));
  const c = await db.client.findUnique({ where: { id }, select: { logoKey: true } });
  if (!c) return { error: "العميل غير موجود" };
  const r = await readImage(fd);
  if ("error" in r) return { error: r.error };
  await db.client.update({ where: { id }, data: { logoKey: r.key, logoUpdatedAt: new Date() } });
  if (c.logoKey) await deleteStoredFile(c.logoKey).catch(() => {});
  refresh();
  revalidatePath(`/clients/directory/${id}`);
  return { success: "تم حفظ الشعار" };
}
export async function removeClientLogo(fd: FormData) {
  await requireSection("clients", "EDIT");
  const id = String(fd.get("id"));
  const c = await db.client.findUnique({ where: { id }, select: { logoKey: true } });
  if (!c?.logoKey) return;
  await db.client.update({ where: { id }, data: { logoKey: null, logoUpdatedAt: new Date() } });
  await deleteStoredFile(c.logoKey).catch(() => {});
  refresh();
  revalidatePath(`/clients/directory/${id}`);
}

// شعار الشركة
export async function uploadCompanyLogo(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const id = String(fd.get("id"));
  const c = await db.company.findUnique({ where: { id }, select: { logoKey: true, clientId: true } });
  if (!c) return { error: "الشركة غير موجودة" };
  const r = await readImage(fd);
  if ("error" in r) return { error: r.error };
  await db.company.update({ where: { id }, data: { logoKey: r.key, logoUpdatedAt: new Date() } });
  if (c.logoKey) await deleteStoredFile(c.logoKey).catch(() => {});
  refresh();
  revalidatePath(`/clients/companies/${id}`);
  revalidatePath(`/clients/directory/${c.clientId}`);
  return { success: "تم حفظ الشعار" };
}
export async function removeCompanyLogo(fd: FormData) {
  await requireSection("clients", "EDIT");
  const id = String(fd.get("id"));
  const c = await db.company.findUnique({ where: { id }, select: { logoKey: true } });
  if (!c?.logoKey) return;
  await db.company.update({ where: { id }, data: { logoKey: null, logoUpdatedAt: new Date() } });
  await deleteStoredFile(c.logoKey).catch(() => {});
  refresh();
  revalidatePath(`/clients/companies/${id}`);
}
