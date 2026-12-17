"use server";

// طلب توقيع العميل على العقد عبر بوابته (بعد اعتماد النص)، وسحب الطلب
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireSection } from "@/lib/auth";
import { pushClientSign } from "@/lib/client-push";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { contractHash } from "@/lib/portal-sign";

export async function requestContractSign(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const c = await db.contract.findUnique({
    where: { id: String(fd.get("id") ?? "") },
    include: { client: { select: { portalToken: true, archivedAt: true } }, signatures: { where: { decision: "SIGNED" }, orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!c?.content) return { error: "العقد بلا نص — أنشئ نص العقد أولاً" };
  if (c.cancelledAt) return { error: "العقد ملغى" };
  if (!c.approvedAt) return { error: "اعتمد نص العقد أولاً (يظهر توقيع الطرف الأول)، ثم اطلب توقيع العميل" };
  if (!c.client.portalToken || c.client.archivedAt) return { error: "فعّل رابط بوابة العميل من ملفه أولاً حتى يصله العقد" };
  const signed = c.signatures[0];
  if (c.clientSignedAt && signed && signed.docHash === contractHash(c)) return { error: "وقّع العميل هذا النص بالفعل" };
  await db.contract.update({ where: { id: c.id }, data: { signRequestedAt: new Date(), clientSignedAt: null } });
  await audit({ action: "UPDATE", userId: user.id, userName: user.name, model: "Contract", recordId: c.id, note: "طلب توقيع العميل عبر البوابة" });
  await pushClientSign(c.clientId);
  revalidatePath(`/clients/contracts/${c.id}`);
  return { success: "أُرسل العقد للعميل، ويظهر له في «العروض والعقود» ببوابته" };
}

export async function cancelContractSign(fd: FormData) {
  await requireSection("clients", "EDIT");
  const id = String(fd.get("id") ?? "");
  await db.contract.updateMany({ where: { id, clientSignedAt: null }, data: { signRequestedAt: null } });
  revalidatePath(`/clients/contracts/${id}`);
}
