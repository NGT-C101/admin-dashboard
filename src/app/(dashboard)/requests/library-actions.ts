"use server";

// مكتبة الإجراءات الحكومية: تحديث دليل الخدمة، وتسجيل تغييرات الجهة وإبلاغ المسؤولين عن المعاملات الجارية
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { GUIDE_MAX, safeOfficialUrl } from "@/lib/gov-library";

const money = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  if (!s) return { ok: true as const, v: null };
  return /^\d{1,9}(\.\d{1,2})?$/.test(s) ? { ok: true as const, v: s } : { ok: false as const, v: null };
};
const pathOf = (id: string) => `/requests/library/${id}`;

export async function saveServiceGuide(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const guide = String(fd.get("guide") ?? "").trim();
  if (guide.length > GUIDE_MAX) return { error: `الدليل أطول من ${GUIDE_MAX} حرف` };
  const rawUrl = String(fd.get("officialUrl") ?? "").trim();
  const officialUrl = safeOfficialUrl(rawUrl);
  if (rawUrl && !officialUrl) return { error: "رابط الجهة يجب أن يبدأ بـ https://" };
  const fee = money(fd.get("stdFee")), gov = money(fd.get("stdGovFees"));
  if (!fee.ok || !gov.ok) return { error: "يجب أن يكون المبلغ رقماً (مثال: 1500 أو 1500.50)" };
  const r = await db.serviceType.updateMany({
    where: { id },
    data: { guide: guide || null, officialUrl, stdFee: fee.v, stdGovFees: gov.v, guideUpdatedAt: new Date() },
  });
  if (!r.count) return { error: "الخدمة غير موجودة" };
  revalidatePath(pathOf(id));
  revalidatePath("/requests/library");
  return { success: "تم حفظ دليل الخدمة" };
}

// أي موظف بصلاحية تعديل المعاملات يقدر يسجّل تغييراً لاحظه عند الجهة
export async function addGuideChange(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const id = String(fd.get("id") ?? "");
  const note = String(fd.get("note") ?? "").trim();
  if (note.length < 5) return { error: "اكتب التغيير بوضوح (مثال: أصبحت الرسوم 650 ريالاً، أو يُطلب عقد إيجار موثّق)" };
  if (note.length > 600) return { error: "التغيير أطول من 600 حرف" };
  const eff = String(fd.get("effectiveOn") ?? "");
  const effectiveOn = /^\d{4}-\d{2}-\d{2}$/.test(eff) ? new Date(`${eff}T00:00:00Z`) : null;
  const service = await db.serviceType.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!service) return { error: "الخدمة غير موجودة" };

  // المسؤولون والمشاركون في المعاملات الجارية لهذه الخدمة
  const open = await db.transaction.findMany({
    where: { serviceTypeId: id, stage: { kind: "OPEN" } },
    select: { assigneeId: true, participants: { select: { userId: true } } },
  });
  const to = [...new Set(open.flatMap((t) => [t.assigneeId, ...t.participants.map((p) => p.userId)]).filter((x): x is string => !!x && x !== user.id))];
  await db.$transaction([
    db.serviceGuideChange.create({ data: { serviceTypeId: id, note, effectiveOn, notified: to.length, createdById: user.id } }),
    db.serviceType.update({ where: { id }, data: { guideUpdatedAt: new Date() } }),
  ]);
  if (to.length) {
    await notify({
      to, actorId: user.id, kind: "TRANSACTION", href: pathOf(id),
      title: `تغيير من الجهة على خدمة «${service.name}» — راجع معاملاتك الجارية`, body: note,
    });
  }
  revalidatePath(pathOf(id));
  revalidatePath("/requests/library");
  return { success: to.length ? `تم التسجيل وإبلاغ ${to.length} من الموظفين المسؤولين عن معاملات جارية` : "تم التسجيل" };
}

export async function deleteGuideChange(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const c = await db.serviceGuideChange.findUnique({ where: { id }, select: { serviceTypeId: true } });
  if (!c) return;
  await db.serviceGuideChange.delete({ where: { id } });
  revalidatePath(pathOf(c.serviceTypeId));
}
