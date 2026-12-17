"use server";

// رسائل «بوابة العميل» من جهة الموظفين: الرد على العميل
import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { pushClientReply } from "@/lib/client-push";

export async function replyClientMessage(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "clients", "EDIT")) return { error: "لا تملك صلاحية الرد على العميل" };
  const clientId = String(fd.get("clientId") ?? "");
  const body = String(fd.get("body") ?? "").trim();
  if (body.length < 2) return { error: "يرجى كتابة الرد" };
  if (body.length > 2000) return { error: "الرد طويل جداً" };
  const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true, portalToken: true } });
  if (!client) return { error: "العميل غير موجود" };
  await db.$transaction([
    db.clientMessage.create({ data: { clientId, byClient: false, body, userId: user.id } }),
    db.clientMessage.updateMany({ where: { clientId, byClient: true, readAt: null }, data: { readAt: new Date() } }),
  ]);
  revalidatePath(`/clients/directory/${clientId}`);
  if (client.portalToken) {
    revalidatePath(`/portal/${client.portalToken}`, "layout");
    void pushClientReply(clientId).catch((e) => console.error("client push failed", e));
  }
  return { success: client.portalToken ? "أُرسل الرد ويظهر للعميل في بوابته" : "حُفظ الرد — لا يوجد رابط بوابة فعّال، فلن يراه العميل حتى يُنشأ الرابط" };
}

export async function markClientMessagesRead(fd: FormData) {
  const user = await requireUser();
  if (!can(user, "clients", "EDIT")) return;
  const clientId = String(fd.get("clientId") ?? "");
  await db.clientMessage.updateMany({ where: { clientId, byClient: true, readAt: null }, data: { readAt: new Date() } });
  revalidatePath(`/clients/directory/${clientId}`);
}
