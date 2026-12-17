"use server";

// إقفال الفترات المحاسبية: إقفال شهر منتهٍ (مدير الحسابات)، والفتح الاستثنائي بسبب مكتوب (مدير النظام فقط)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { lockedThrough } from "@/lib/period-lock";
import { DAY_MS, monthBounds, riyadhToday } from "@/lib/time";

const PATH = "/accounts/period-lock";
function refresh() {
  revalidatePath(PATH);
  revalidatePath("/accounts", "layout");
}

export async function lockPeriod(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const month = String(fd.get("month") ?? "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { error: "اختر الشهر المراد إقفاله" };
  const through = new Date(monthBounds(month).end.getTime() - DAY_MS); // آخر يوم في الشهر
  if (through >= riyadhToday()) return { error: "لا يُقفل إلا شهر انتهى بالكامل" };
  const cur = await lockedThrough();
  if (cur && through <= cur) return { error: `الفترة مقفلة بالفعل حتى ${formatDate(cur)}` };
  if (fd.get("confirm") !== "on") return { error: "يرجى تأكيد مراجعة قائمة ما قبل الإقفال" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  await db.periodLock.create({ data: { through, note, lockedById: user.id } });
  await (await import("@/lib/ledger")).syncLedger();
  await notify({
    to: await sectionUsers("accounts", "MANAGE"), actorId: user.id, kind: "ACCOUNTS", href: PATH,
    title: `أُقفلت الفترة المحاسبية حتى ${formatDate(through)}`, body: `بواسطة ${user.name}${note ? ` — ${note}` : ""}`,
  });
  refresh();
  return { success: `أُقفلت الفترة حتى ${formatDate(through)} — لا تُضاف أو تُعدَّل أو تُحذف مستندات مالية بتاريخ داخلها` };
}

export async function releaseLock(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  if (!user.isAdmin) return { error: "فتح فترة مقفلة صلاحية مدير النظام فقط" };
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "يرجى كتابة سبب الفتح (5 أحرف على الأقل)" };
  const latest = await db.periodLock.findFirst({ where: { releasedAt: null }, orderBy: { through: "desc" } });
  if (!latest || latest.id !== String(fd.get("id") ?? "")) return { error: "يُفتح آخر إقفال ساري فقط — حدّث الصفحة" };
  const r = await db.periodLock.updateMany({ where: { id: latest.id, releasedAt: null }, data: { releasedAt: new Date(), releasedById: user.id, releaseNote: reason.slice(0, 300) } });
  if (!r.count) return { error: "سبق فتح هذا الإقفال" };
  const now = await lockedThrough();
  await notify({
    to: await sectionUsers("accounts", "MANAGE"), actorId: user.id, kind: "ACCOUNTS", href: PATH,
    title: `فُتحت الفترة المحاسبية المقفلة حتى ${formatDate(latest.through)}`,
    body: `${user.name}: ${reason}${now ? ` — الإقفال الساري الآن حتى ${formatDate(now)}` : " — لا توجد فترة مقفلة الآن"}`,
  });
  refresh();
  return { success: now ? `فُتحت الفترة — الإقفال الساري الآن حتى ${formatDate(now)}` : "فُتحت الفترة — لا توجد فترة مقفلة الآن" };
}
