"use server";

// خطة سداد الفاتورة بالأقساط: إنشاء وتعديل موعد قسط وحذف الخطة
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { buildPlan, planNet } from "@/lib/installments";
import { balanceOf } from "@/lib/invoices";
import { DAY_MS, parseDateKey, riyadhToday } from "@/lib/time";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const planSchema = z.object({
  id: z.string().min(1),
  count: z.coerce.number().int("عدد الأقساط رقم صحيح").min(2, "أقل خطة قسطان").max(36, "بحد أقصى 36 قسطاً"),
  firstDue: z.string().regex(dateRe, "يرجى تحديد موعد القسط الأول"),
  every: z.enum(["month", "2weeks", "week"]),
  down: optionalText.refine((v) => v === null || /^\d+(\.\d{1,2})?$/.test(v), "الدفعة الأولى يجب أن تكون رقماً"),
});

function refresh(id: string, clientId?: string) {
  revalidatePath(`/accounts/invoices/${id}`);
  revalidatePath("/accounts/collections");
  revalidatePath("/accounts/cashflow");
  if (clientId) revalidatePath(`/accounts/statements/${clientId}`);
}

export async function createPlan(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const parsed = planSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const inv = await db.invoice.findUnique({
    where: { id: d.id },
    select: { id: true, kind: true, status: true, total: true, paid: true, credited: true, debited: true, clientId: true, issueDate: true, _count: { select: { installments: true } } },
  });
  if (!inv || inv.kind !== "INVOICE" || inv.status !== "ISSUED") return { error: "خطة السداد للفواتير الصادرة فقط" };
  if (inv._count.installments) return { error: "للفاتورة خطة سداد — احذفها أولاً لإنشاء خطة جديدة" };
  if (balanceOf(inv) <= 0) return { error: "الفاتورة مسددة — لا حاجة لخطة سداد" };
  const net = planNet(inv), down = d.down ? Number(d.down) : 0;
  if (down >= net) return { error: "الدفعة الأولى يجب أن تكون أقل من صافي الفاتورة" };
  const firstDue = parseDateKey(d.firstDue), today = riyadhToday();
  if (inv.issueDate && firstDue < inv.issueDate) return { error: "موعد القسط الأول لا يسبق تاريخ الفاتورة" };
  if (firstDue.getTime() - today.getTime() > 365 * DAY_MS) return { error: "موعد القسط الأول بحد أقصى سنة من اليوم" };
  const plan = buildPlan(net, d.count, firstDue, d.every, down);
  if (plan.some((p) => p.amount <= 0)) return { error: "عدد الأقساط كبير على المبلغ" };
  await db.$transaction(async (tx) => {
    await tx.invoiceInstallment.createMany({ data: plan.map((p) => ({ ...p, invoiceId: inv.id })) });
    // تاريخ استحقاق الفاتورة يصبح موعد آخر قسط، وتأخر الأقساط يُتابَع قسطاً قسطاً
    await tx.invoice.update({ where: { id: inv.id }, data: { dueDate: plan[plan.length - 1].dueOn } });
  });
  refresh(inv.id, inv.clientId);
  return { success: `أُنشئت خطة سداد من ${d.count} أقساط — المدفوع سابقاً يُحسب من القسط الأول` };
}

export async function moveInstallment(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("installmentId") ?? ""), raw = String(fd.get("dueOn") ?? "");
  if (!dateRe.test(raw)) return { error: "يرجى إدخال الموعد الجديد" };
  const inst = await db.invoiceInstallment.findUnique({ where: { id }, include: { invoice: { select: { id: true, clientId: true, installments: { select: { seq: true, dueOn: true } } } } } });
  if (!inst) return { error: "القسط غير موجود" };
  const dueOn = parseDateKey(raw);
  const prev = inst.invoice.installments.find((x) => x.seq === inst.seq - 1), next = inst.invoice.installments.find((x) => x.seq === inst.seq + 1);
  if ((prev && dueOn < prev.dueOn) || (next && dueOn > next.dueOn)) return { error: "الموعد يجب أن يبقى بين موعدي القسطين السابق واللاحق" };
  await db.$transaction(async (tx) => {
    await tx.invoiceInstallment.update({ where: { id }, data: { dueOn } });
    if (!next) await tx.invoice.update({ where: { id: inst.invoice.id }, data: { dueDate: dueOn } });
  });
  refresh(inst.invoice.id, inst.invoice.clientId);
  return { success: `نُقل القسط ${inst.seq} إلى الموعد الجديد` };
}

export async function deletePlan(fd: FormData) {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id") ?? "");
  const inv = await db.invoice.findUnique({ where: { id }, select: { id: true, clientId: true } });
  if (!inv) return;
  await db.invoiceInstallment.deleteMany({ where: { invoiceId: id } });
  refresh(id, inv.clientId);
}
