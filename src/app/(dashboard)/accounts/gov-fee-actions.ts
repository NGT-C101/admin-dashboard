"use server";

// استرداد الرسوم الحكومية التي دفعها المكتب عن العملاء (من صفحة الحسابات)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { riyadhToday } from "@/lib/time";

/** id = رسم واحد، أو clientId = كل رسوم العميل غير المستردة */
export async function markFeesReimbursed(fd: FormData) {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id") ?? ""), clientId = String(fd.get("clientId") ?? "");
  if (!id && !clientId) return;
  await db.txPayment.updateMany({
    where: { payer: "OFFICE", reimbursedAt: null, ...(id ? { id } : { transaction: { company: { clientId } } }) },
    data: { reimbursedAt: riyadhToday() },
  });
  revalidatePath("/accounts/gov-fees");
  revalidatePath("/accounts/cashflow");
  if (clientId) revalidatePath(`/accounts/statements/${clientId}`);
}
