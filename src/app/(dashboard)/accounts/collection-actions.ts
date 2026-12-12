"use server";

// متابعة التحصيل: تسجيل التذكيرات والاتصالات ووعود السداد والاعتراضات
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { DAY_MS, parseDateKey, riyadhToday } from "@/lib/time";

const schema = z.object({
  clientId: z.string().min(1),
  kind: z.enum(["REMINDER", "CALL", "PROMISE", "DISPUTE", "NOTE"]),
  note: optionalText.refine((v) => !v || v.length <= 1000, "الملاحظة بحد أقصى 1000 حرف"),
  promisedOn: optionalText.refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "تاريخ الوعد غير صحيح"),
  amount: optionalText.refine((v) => v === null || /^\d+(\.\d{1,2})?$/.test(v), "المبلغ يجب أن يكون رقماً"),
  invoiceId: optionalText,
});

function refresh(clientId: string) {
  revalidatePath("/accounts/collections");
  revalidatePath(`/accounts/statements/${clientId}`);
}

export async function addCollectionNote(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const today = riyadhToday();
  let promisedOn: Date | null = null;
  if (d.kind === "PROMISE") {
    if (!d.promisedOn) return { error: "يرجى تحديد تاريخ السداد الذي وعد به العميل" };
    promisedOn = parseDateKey(d.promisedOn);
    if (promisedOn < today) return { error: "تاريخ الوعد لا يكون في الماضي" };
    if (promisedOn.getTime() - today.getTime() > 120 * DAY_MS) return { error: "تاريخ الوعد بحد أقصى 120 يوماً من اليوم" };
  } else if (!d.note && d.kind !== "REMINDER") return { error: "يرجى كتابة ما دار مع العميل" };
  if (d.kind === "DISPUTE" && !d.note) return { error: "يرجى كتابة سبب اعتراض العميل" };
  const client = await db.client.findUnique({ where: { id: d.clientId }, select: { id: true } });
  if (!client) return { error: "العميل غير موجود" };
  if (d.invoiceId) {
    const inv = await db.invoice.findFirst({ where: { id: d.invoiceId, clientId: d.clientId }, select: { id: true } });
    if (!inv) return { error: "الفاتورة لا تخص هذا العميل" };
  }
  await db.collectionNote.create({
    data: {
      clientId: d.clientId, kind: d.kind, note: d.note, promisedOn, amount: d.kind === "PROMISE" && d.amount ? Number(d.amount) : null,
      invoiceId: d.invoiceId, createdById: user.id,
    },
  });
  refresh(d.clientId);
  return { success: d.kind === "PROMISE" ? "سُجّل الوعد — ستصلك تذكرة يوم السداد إن لم تُسجَّل دفعة" : "تم تسجيل المتابعة" };
}

/** يُستدعى عند الضغط على «تذكير واتساب» */
export async function logReminder(clientId: string) {
  const user = await requireSection("accounts", "EDIT");
  const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) return { ok: false };
  // تذكير واحد في اليوم يكفي في السجل
  const since = new Date(Date.now() - 12 * 3600_000);
  const recent = await db.collectionNote.findFirst({ where: { clientId, kind: "REMINDER", createdById: user.id, createdAt: { gte: since } }, select: { id: true } });
  if (!recent) await db.collectionNote.create({ data: { clientId, kind: "REMINDER", note: "تذكير بالسداد عبر واتساب", createdById: user.id } });
  refresh(clientId);
  return { ok: true };
}

export async function deleteCollectionNote(fd: FormData) {
  const user = await requireSection("accounts", "EDIT");
  const id = String(fd.get("id"));
  const n = await db.collectionNote.findUnique({ where: { id }, select: { clientId: true, createdById: true, createdAt: true } });
  if (!n) return;
  const own = n.createdById === user.id && Date.now() - n.createdAt.getTime() < DAY_MS;
  if (!own && !can(user, "accounts", "MANAGE")) return;
  await db.collectionNote.delete({ where: { id } });
  refresh(n.clientId);
}
