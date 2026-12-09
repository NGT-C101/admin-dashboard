"use server";

// نقل عملاء موظف إلى موظف آخر (إجازة، استقالة، إعادة توزيع)
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { CLIENTS_AR, countAr } from "@/lib/client-service-labels";

export async function transferClients(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "MANAGE");
  const from = String(fd.get("from") ?? ""), to = String(fd.get("to") ?? "");
  const ids = fd.getAll("ids").map(String).filter(Boolean).slice(0, 2000);
  const withDeals = fd.get("deals") === "on", withFollow = fd.get("followups") === "on", withComplaints = fd.get("complaints") === "on";
  if (!from || !to) return { error: "يرجى اختيار الموظفَين" };
  if (from === to) return { error: "لا يمكن النقل إلى الموظف نفسه" };
  if (!ids.length) return { error: "يرجى اختيار عميل واحد على الأقل" };
  const target = await db.user.findFirst({ where: { id: to, active: true }, select: { id: true, name: true } });
  if (!target) return { error: "الموظف المستلم غير موجود أو موقوف" };
  const clientIds = (await db.client.findMany({ where: { id: { in: ids }, accountManagerId: from }, select: { id: true } })).map((c) => c.id);
  if (!clientIds.length) return { error: "العملاء المختارون لا يتبعون هذا الموظف" };
  const r = await db.$transaction(async (tx) => ({
    clients: (await tx.client.updateMany({ where: { id: { in: clientIds } }, data: { accountManagerId: to } })).count,
    deals: withDeals ? (await tx.deal.updateMany({ where: { clientId: { in: clientIds }, ownerId: from, stage: { notIn: ["WON", "LOST"] } }, data: { ownerId: to } })).count : 0,
    follow: withFollow ? (await tx.interaction.updateMany({ where: { clientId: { in: clientIds }, followUpDone: false, followUpAt: { not: null }, OR: [{ assigneeId: from }, { assigneeId: null, createdById: from }] }, data: { assigneeId: to } })).count : 0,
    complaints: withComplaints ? (await tx.clientComplaint.updateMany({ where: { clientId: { in: clientIds }, assigneeId: from, status: { not: "RESOLVED" } }, data: { assigneeId: to } })).count : 0,
  }));
  const parts = [
    countAr(r.clients, CLIENTS_AR),
    r.deals && countAr(r.deals, ["صفقة مفتوحة", "صفقتان مفتوحتان", "صفقات مفتوحة", "صفقة مفتوحة"]),
    r.follow && countAr(r.follow, ["متابعة معلّقة", "متابعتان معلّقتان", "متابعات معلّقة", "متابعة معلّقة"]),
    r.complaints && countAr(r.complaints, ["شكوى", "شكويان", "شكاوى", "شكوى"]),
  ].filter(Boolean).join("، ");
  await notify({ to: [to], actorId: user.id, kind: "CLIENT", href: `/clients/directory?manager=${to}`, title: `نُقل إليك ${parts}`, body: `بواسطة ${user.name}` });
  revalidatePath("/clients/directory");
  redirect(`/clients/transfer?done=${encodeURIComponent(`تم نقل ${parts} إلى ${target.name}`)}`);
}
