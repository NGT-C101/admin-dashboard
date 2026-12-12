"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { saveCashBalance } from "@/lib/cashflow";
import type { FormState } from "@/lib/forms";
import { dateKey, riyadhToday } from "@/lib/time";

/** الرصيد النقدي الحالي (مجموع الحسابات البنكية والصندوق) نقطة بداية للتوقع */
export async function setCashBalance(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const raw = String(fd.get("amount") ?? "").replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) return { error: "الرصيد يجب أن يكون رقماً (مثال: 250000)" };
  await saveCashBalance({ amount: Number(raw), asOf: dateKey(riyadhToday()), by: user.name });
  revalidatePath("/accounts/cashflow");
  return { success: "حُفظ الرصيد الحالي" };
}
