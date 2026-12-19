"use server";

// استلام دفعة من العميل من كشف حسابه: مبلغ واحد يُوزَّع على فواتيره (الأقدم أولاً) ثم رسومه الحكومية — بدل تسجيلها فاتورةً فاتورة
import { revalidatePath } from "next/cache";
import type { PaymentMethod } from "@prisma/client";
import { requireSection } from "@/lib/auth";
import { afterAllocation, applyAllocation, planAllocation, planError } from "@/lib/allocate";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { METHOD_LABELS } from "@/lib/invoices";
import { lockError } from "@/lib/period-lock";
import { parseDateKey, riyadhToday } from "@/lib/time";

export async function receiveClientPayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const clientId = String(fd.get("clientId") ?? "");
  const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) return { error: "العميل غير موجود" };
  const raw = String(fd.get("amount") ?? "").replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) return { error: "المبلغ يجب أن يكون رقماً أكبر من صفر" };
  const amount = Number(raw);
  const key = String(fd.get("paidOn") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return { error: "يرجى اختيار تاريخ الدفع" };
  const paidOn = parseDateKey(key);
  if (paidOn > riyadhToday()) return { error: "تاريخ الدفع لا يكون في المستقبل" };
  const locked = await lockError(paidOn);
  if (locked) return { error: locked };
  const m = String(fd.get("method") ?? "BANK_TRANSFER");
  const method = (m in METHOD_LABELS ? m : "BANK_TRANSFER") as PaymentMethod;
  const reference = String(fd.get("reference") ?? "").trim().slice(0, 100) || null;
  const plan = await planAllocation(clientId, Math.round(amount * 100), fd.get("mode") === "gov" ? "gov" : "client");
  const err = planError(plan, "الدفعة");
  if (err) return { error: err };
  await db.$transaction((tx) => applyAllocation(tx, plan, { paidOn, reference, notes: "دفعة من كشف حساب العميل", userId: user.id, method }));
  const text = await afterAllocation(plan, user.id, amount, METHOD_LABELS[method]);
  for (const p of ["/accounts/invoices", "/accounts/payments", "/accounts/collections", "/accounts/gov-fees", "/accounts/cashflow", `/accounts/statements/${clientId}`, `/clients/directory/${clientId}`]) revalidatePath(p);
  return { success: `سُجّلت الدفعة: ${text}` };
}
