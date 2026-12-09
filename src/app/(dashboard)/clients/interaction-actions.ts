"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalText } from "@/lib/forms";

const schema = z
  .object({
    clientId: z.string().min(1, "يرجى اختيار العميل"),
    companyId: optionalText,
    type: z.enum(["CALL", "WHATSAPP", "MEETING", "VISIT", "EMAIL", "OTHER"]),
    occurredAt: optionalText.transform((v) => (v ? new Date(v) : new Date())),
    summary: z.string().trim().min(3, "يرجى إدخال ملخص التواصل"),
    followUpAt: optionalText.transform((v) => (v ? new Date(v) : null)),
    followUpNote: optionalText,
    assigneeId: optionalText,
    attendees: optionalText,
    minutes: optionalText,
  })
  .refine((d) => !d.followUpNote || d.followUpAt, { message: "يرجى تحديد موعد المتابعة" });

function revalidateAll(clientId: string, companyId?: string | null) {
  revalidatePath(`/clients/directory/${clientId}`);
  if (companyId) revalidatePath(`/clients/companies/${companyId}`);
  revalidatePath("/clients/communications");
  revalidatePath("/clients/alerts");
  revalidatePath("/");
}

export async function createInteraction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (d.companyId) {
    const co = await db.company.findUnique({ where: { id: d.companyId } });
    if (!co || co.clientId !== d.clientId) return { error: "الشركة لا تتبع هذا العميل" };
  }
  // بنود العمل من محضر الاجتماع: item_title[] / item_user[] / item_due[]
  const titles = formData.getAll("act_title").map((v) => String(v).trim());
  const users = formData.getAll("act_user").map(String), dues = formData.getAll("act_due").map(String);
  const actions = titles.map((title, i) => ({ title: title.slice(0, 300), assigneeId: users[i] || null, dueAt: /^\d{4}-\d{2}-\d{2}$/.test(dues[i] ?? "") ? new Date(`${dues[i]}T00:00:00Z`) : null }))
    .filter((a) => a.title.length >= 2).slice(0, 10);
  const it = await db.interaction.create({
    data: { ...d, assigneeId: d.followUpAt ? d.assigneeId ?? user.id : null, createdById: user.id, actions: { create: actions } },
    include: { client: { select: { name: true } } },
  });
  const notifyTo = [...new Set(actions.map((a) => a.assigneeId).filter((x): x is string => !!x && x !== user.id))];
  if (notifyTo.length) {
    const { notify } = await import("@/lib/notifications");
    await notify({ to: notifyTo, actorId: user.id, kind: "CLIENT", href: `/clients/directory/${d.clientId}?tab=communications`, title: `بند عمل مسند إليك من اجتماع مع ${it.client.name}`, body: actions.filter((a) => notifyTo.includes(a.assigneeId!)).map((a) => `• ${a.title}`).join("\n") });
  }
  revalidateAll(d.clientId, d.companyId);
  return { success: "تم التسجيل ✅" };
}

export async function toggleFollowUp(formData: FormData) {
  await requireSection("clients", "EDIT");
  const it = await db.interaction.findUnique({ where: { id: String(formData.get("id")) } });
  if (!it) return;
  await db.interaction.update({ where: { id: it.id }, data: { followUpDone: !it.followUpDone } });
  revalidateAll(it.clientId, it.companyId);
}

export async function deleteInteraction(formData: FormData) {
  const user = await requireSection("clients", "EDIT");
  const it = await db.interaction.findUnique({ where: { id: String(formData.get("id")) } });
  if (!it || (!can(user, "clients", "MANAGE") && it.createdById !== user.id)) return;
  await db.interaction.delete({ where: { id: it.id } });
  revalidateAll(it.clientId, it.companyId);
}

export async function toggleMeetingAction(formData: FormData) {
  await requireSection("clients", "EDIT");
  const a = await db.meetingAction.findUnique({ where: { id: String(formData.get("id")) }, include: { interaction: { select: { clientId: true, companyId: true } } } });
  if (!a) return;
  await db.meetingAction.update({ where: { id: a.id }, data: { doneAt: a.doneAt ? null : new Date() } });
  revalidateAll(a.interaction.clientId, a.interaction.companyId);
  revalidatePath("/clients/calendar");
}
