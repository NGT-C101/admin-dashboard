"use server";

// رحلة المستثمر: بدء الرحلة بالمراحل الافتراضية، وتعديل المراحل وترتيبها وربطها بمعاملة
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { DEFAULT_JOURNEY } from "@/lib/journey";

const MAX_STAGES = 20;
const day = z.preprocess((v) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`) : null), z.date({ error: "تاريخ غير صحيح" }).nullable());

const schema = z.object({
  id: z.string().optional(),
  companyId: z.string().min(1),
  title: z.string().trim().min(2, "يرجى إدخال اسم المرحلة").max(120),
  status: z.enum(["PENDING", "IN_PROGRESS", "DONE", "SKIPPED"]),
  dueAt: day,
  doneAt: day,
  transactionId: z.string().optional().transform((v) => v || null),
  notes: z.string().trim().max(500).optional().transform((v) => v || null),
});

async function back(companyId: string) {
  const c = await db.company.findUnique({ where: { id: companyId }, select: { clientId: true } });
  if (c) revalidatePath(`/clients/directory/${c.clientId}`);
}

export async function startJourney(fd: FormData) {
  await requireSection("clients", "EDIT");
  const companyId = String(fd.get("companyId") ?? "");
  const co = await db.company.findUnique({ where: { id: companyId }, select: { id: true, _count: { select: { journey: true } } } });
  if (!co || co._count.journey) return;
  await db.companyJourneyStage.createMany({ data: DEFAULT_JOURNEY.map((title, order) => ({ companyId, title, order })) });
  await back(companyId);
}

export async function saveJourneyStage(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { id, companyId, ...d } = p.data;
  if (d.transactionId) {
    const tx = await db.transaction.findFirst({ where: { id: d.transactionId, companyId }, select: { id: true } });
    if (!tx) return { error: "المعاملة المختارة لا تخص هذه الشركة" };
  }
  const data = { ...d, doneAt: d.status === "DONE" ? d.doneAt : null };
  if (id) {
    const r = await db.companyJourneyStage.findFirst({ where: { id, companyId } });
    if (!r) return { error: "المرحلة غير موجودة" };
    await db.companyJourneyStage.update({ where: { id }, data });
  } else {
    const n = await db.companyJourneyStage.count({ where: { companyId } });
    if (n >= MAX_STAGES) return { error: `الحد الأقصى ${MAX_STAGES} مرحلة` };
    await db.companyJourneyStage.create({ data: { ...data, companyId, order: n } });
  }
  await back(companyId);
  return { success: id ? "تم حفظ المرحلة" : "تمت إضافة المرحلة" };
}

export async function moveJourneyStage(fd: FormData) {
  await requireSection("clients", "EDIT");
  const r = await db.companyJourneyStage.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  const all = await db.companyJourneyStage.findMany({ where: { companyId: r.companyId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = all.findIndex((s) => s.id === r.id);
  const j = fd.get("dir") === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((s, order) => db.companyJourneyStage.update({ where: { id: s.id }, data: { order } })));
  await back(r.companyId);
}

export async function deleteJourneyStage(fd: FormData) {
  await requireSection("clients", "EDIT");
  const r = await db.companyJourneyStage.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  await db.companyJourneyStage.delete({ where: { id: r.id } });
  await back(r.companyId);
}
