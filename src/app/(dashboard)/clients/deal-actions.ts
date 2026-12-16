"use server";

// مسار المبيعات: إنشاء الصفقات وتحريكها بين المراحل وإغلاقها
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DealStage } from "@prisma/client";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEAL_STAGE_LABELS, STAGE_ORDER, dealCode } from "@/lib/deals";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { num, optDate, optId, text } from "@/lib/pr-form";

const fields = {
  title: z.string({ message: "يرجى كتابة عنوان الصفقة" }).trim().min(3, "يرجى كتابة عنوان الصفقة").max(150),
  value: num("القيمة المتوقعة غير صحيحة", 100_000_000),
  expectedClose: optDate,
  source: text(80),
  serviceTypeId: optId,
  ownerId: optId,
  nextStep: text(200),
  nextStepAt: optDate,
  notes: text(2000),
  campaignId: optId,
  eventId: optId,
};
const createSchema = z.object({
  ...fields,
  clientId: optId,
  newClientName: text(150),
  newClientPhone: text(30),
  opportunityKey: text(120),
  guestId: optId,
});

const back = (id?: string, clientId?: string) => {
  revalidatePath("/clients/pipeline");
  if (id) revalidatePath(`/clients/pipeline/${id}`);
  if (clientId) revalidatePath(`/clients/directory/${clientId}`);
  revalidatePath("/clients/opportunities");
};

export async function createDeal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = createSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { clientId, newClientName, newClientPhone, opportunityKey, guestId, ...d } = p.data;
  let cid = clientId;
  if (!cid) {
    if (!newClientName || newClientName.length < 2) return { error: "يرجى اختيار العميل أو كتابة اسم العميل المحتمل" };
    const c = await db.client.create({ data: { name: newClientName, phone: newClientPhone, status: "LEAD", source: d.source, accountManagerId: d.ownerId ?? user.id } });
    cid = c.id;
  } else if (!(await db.client.findUnique({ where: { id: cid }, select: { id: true } }))) return { error: "العميل غير موجود" };
  const deal = await db.deal.create({
    data: { ...d, clientId: cid, ownerId: d.ownerId ?? user.id, createdById: user.id, opportunityKey, history: { create: { to: "NEW", byId: user.id } } },
  });
  if (deal.ownerId && deal.ownerId !== user.id) {
    await notify({ to: [deal.ownerId], actorId: user.id, kind: "CLIENT", href: `/clients/pipeline/${deal.id}`, title: `أُسندت إليك الصفقة ${dealCode(deal.number)}`, body: deal.title });
  }
  // ضيف فعالية تحوّل لعميل محتمل: يُربط بالعميل حتى لا يُحوَّل مرتين
  if (guestId && d.eventId) await db.prEventGuest.updateMany({ where: { id: guestId, eventId: d.eventId, clientId: null }, data: { clientId: cid } });
  if (d.eventId) revalidatePath(`/pr/events/${d.eventId}`);
  if (d.campaignId) revalidatePath(`/pr/campaigns/${d.campaignId}`);
  back(undefined, cid);
  redirect(`/clients/pipeline/${deal.id}`);
}

export async function updateDeal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = z.object(fields).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id"));
  const deal = await db.deal.findUnique({ where: { id } });
  if (!deal) return { error: "الصفقة غير موجودة" };
  await db.deal.update({ where: { id }, data: p.data });
  if (p.data.ownerId && p.data.ownerId !== deal.ownerId && p.data.ownerId !== user.id) {
    await notify({ to: [p.data.ownerId], actorId: user.id, kind: "CLIENT", href: `/clients/pipeline/${id}`, title: `أُسندت إليك الصفقة ${dealCode(deal.number)}`, body: deal.title });
  }
  back(id, deal.clientId);
  return { success: "تم حفظ الصفقة" };
}

// تحريك الصفقة لمرحلة (الخسارة تتطلب سبباً، والكسب يفعّل العميل المحتمل)
async function move(id: string, to: DealStage, userId: string, lostReason?: string | null) {
  const deal = await db.deal.findUnique({ where: { id }, include: { client: { select: { status: true } } } });
  if (!deal) return "الصفقة غير موجودة";
  if (deal.stage === to) return null;
  if (to === "LOST" && !lostReason) return "يرجى ذكر سبب خسارة الصفقة";
  const closing = to === "WON" || to === "LOST";
  await db.$transaction([
    db.deal.update({
      where: { id },
      data: { stage: to, stageChangedAt: new Date(), closedAt: closing ? new Date() : null, lostReason: to === "LOST" ? lostReason : null },
    }),
    db.dealStageLog.create({ data: { dealId: id, from: deal.stage, to, byId: userId } }),
    ...(to === "WON" && deal.client.status !== "ACTIVE" ? [db.client.update({ where: { id: deal.clientId }, data: { status: "ACTIVE" } })] : []),
  ]);
  if (deal.ownerId && deal.ownerId !== userId) {
    await notify({ to: [deal.ownerId], actorId: userId, kind: "CLIENT", href: `/clients/pipeline/${id}`, title: `الصفقة ${dealCode(deal.number)} انتقلت إلى «${DEAL_STAGE_LABELS[to]}»`, body: deal.title });
  }
  back(id, deal.clientId);
  return null;
}

export async function moveDeal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const to = String(fd.get("to")) as DealStage;
  if (!STAGE_ORDER.includes(to)) return { error: "مرحلة غير صحيحة" };
  const sel = String(fd.get("lostReason") ?? "").trim();
  const detail = String(fd.get("lostDetail") ?? "").trim();
  const reason = !sel || sel === "أخرى" ? detail : detail ? `${sel} — ${detail}` : sel;
  const err = await move(String(fd.get("id")), to, user.id, reason.slice(0, 300) || null);
  if (err) return { error: err };
  return { success: to === "WON" ? "مبروك! تم تسجيل كسب الصفقة" : `نُقلت الصفقة إلى «${DEAL_STAGE_LABELS[to]}»` };
}

// نقل سريع من لوحة كانبان (سحب وإفلات) — بلا خسارة (تتطلب سبباً من صفحة الصفقة)
export async function dragDeal(id: string, to: DealStage) {
  const user = await requireSection("clients", "EDIT");
  if (!STAGE_ORDER.includes(to) || to === "LOST") return { error: "مرحلة غير صحيحة" };
  const err = await move(id, to, user.id);
  return err ? { error: err } : { ok: true };
}

export async function deleteDeal(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const d = await db.deal.findUnique({ where: { id: String(fd.get("id")) } });
  if (!d) return;
  await db.$transaction([db.dealStageLog.deleteMany({ where: { dealId: d.id } }), db.deal.delete({ where: { id: d.id } })]);
  back(undefined, d.clientId);
  redirect("/clients/pipeline");
}

// أزرار المراحل في صفحة الصفقة (نقل مباشر لمرحلة مفتوحة أو إعادة فتح)
export async function stepDeal(fd: FormData) {
  const user = await requireSection("clients", "EDIT");
  const to = String(fd.get("to")) as DealStage;
  if (!STAGE_ORDER.includes(to) || to === "LOST" || to === "WON") return;
  await move(String(fd.get("id")), to, user.id);
}
