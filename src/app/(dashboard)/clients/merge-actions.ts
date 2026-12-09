"use server";

// دمج عميلين مكررين: نقل كل السجلات إلى العميل الأساسي ثم حذف المكرر
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";

export async function mergeClients(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "MANAGE");
  const keepId = String(fd.get("keepId") ?? ""), dropId = String(fd.get("dropId") ?? "");
  if (!keepId || !dropId || keepId === dropId) return { error: "يرجى اختيار عميلين مختلفين" };
  const [keep, drop] = await Promise.all([db.client.findUnique({ where: { id: keepId } }), db.client.findUnique({ where: { id: dropId } })]);
  if (!keep || !drop) return { error: "أحد العميلين غير موجود" };
  const move = { where: { clientId: dropId }, data: { clientId: keepId } };
  await db.$transaction(async (tx) => {
    await tx.company.updateMany(move);
    await tx.document.updateMany(move);
    await tx.contract.updateMany(move);
    await tx.interaction.updateMany(move);
    await tx.quote.updateMany(move);
    await tx.letter.updateMany(move);
    await tx.survey.updateMany(move);
    await tx.prEventGuest.updateMany(move);
    await tx.deal.updateMany(move);
    await tx.clientRepresentative.updateMany(move);
    await tx.client.updateMany({ where: { referredById: dropId }, data: { referredById: keepId } });
    await tx.client.delete({ where: { id: dropId } });
    // استكمال الحقول الفارغة في الأساسي من المكرر
    const fill = <K extends keyof typeof keep>(k: K) => (keep[k] ?? drop[k]) as (typeof keep)[K];
    await tx.client.update({
      where: { id: keepId },
      data: {
        nationalId: fill("nationalId"), phone: fill("phone"), phone2: keep.phone2 ?? (drop.phone && drop.phone !== keep.phone ? drop.phone : drop.phone2),
        email: fill("email"), nationality: fill("nationality"), city: fill("city"), source: fill("source"),
        accountManagerId: fill("accountManagerId"), referredById: keep.referredById ?? (drop.referredById === keepId ? null : drop.referredById),
        vip: keep.vip || drop.vip, status: keep.status === "ACTIVE" || drop.status === "ACTIVE" ? "ACTIVE" : keep.status,
        tags: [...new Set([...keep.tags, ...drop.tags])],
        notes: [keep.notes, drop.notes && `(من الملف المدموج ${drop.name}) ${drop.notes}`].filter(Boolean).join("\n") || null,
        alertNote: fill("alertNote"), alertLevel: fill("alertLevel"), alertUpdatedAt: fill("alertUpdatedAt"),
        logoKey: fill("logoKey"), logoUpdatedAt: fill("logoUpdatedAt"),
      },
    });
    await tx.interaction.create({ data: { clientId: keepId, type: "OTHER", summary: `دُمج ملف العميل المكرر «${drop.name}» في هذا الملف`, occurredAt: new Date(), createdById: user.id } });
  });
  revalidatePath("/clients/duplicates");
  redirect(`/clients/directory/${keepId}?tab=timeline`);
}

export async function ignoreDuplicate(fd: FormData) {
  const user = await requireSection("clients", "MANAGE");
  const key = String(fd.get("key") ?? "").slice(0, 120);
  if (!key.startsWith("dup:")) return;
  await db.opportunityDismissal.upsert({ where: { key }, create: { key, until: new Date("2099-01-01"), reason: "ليسا مكررين", byId: user.id }, update: { until: new Date("2099-01-01") } });
  revalidatePath("/clients/duplicates");
}
