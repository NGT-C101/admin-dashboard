"use server";

// برنامج الإحالة (جهة الموظفين): متابعة الترشيحات وتحويلها إلى عملاء محتملين، اعتماد المكافآت وصرفها، والسياسة
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { getReferralPolicy, parseReferralPolicy, saveReferralPolicy } from "@/lib/referrals";

const PATH = "/clients/referrals";
const GONE = "السجل غير موجود";

// إضافة ترشيح يدوياً (وصل هاتفياً أو في زيارة)
export async function addReferralLead(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const referrerId = String(fd.get("referrerId") ?? "");
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  const company = String(fd.get("company") ?? "").trim().slice(0, 150) || null;
  const phone = String(fd.get("phone") ?? "").replace(/[\s-]/g, "").slice(0, 20) || null;
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  if (!referrerId) return { error: "يرجى اختيار العميل المُحيل" };
  if (name.length < 3) return { error: "يرجى كتابة اسم المرشَّح" };
  if (phone && !/^\+?\d{8,15}$/.test(phone)) return { error: "رقم الجوال غير صحيح" };
  const ref = await db.client.findFirst({ where: { id: referrerId, archivedAt: null }, select: { id: true } });
  if (!ref) return { error: "العميل المُحيل غير موجود" };
  await db.referralLead.create({ data: { referrerId, name, company, phone, note, byClient: false, handledById: user.id } });
  revalidatePath(PATH);
  return { success: "تمت إضافة الترشيح" };
}

export async function setLeadStatus(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const status = String(fd.get("status") ?? "");
  if (status !== "CONTACTED" && status !== "DECLINED" && status !== "NEW") return { error: "حالة غير صالحة" };
  const r = await db.referralLead.updateMany({ where: { id: String(fd.get("id") ?? ""), status: { not: "CONVERTED" } }, data: { status, handledById: user.id } });
  if (!r.count) return { error: GONE };
  revalidatePath(PATH);
  return { success: "تم تحديث الحالة" };
}

// تحويل الترشيح إلى عميل محتمل مربوط بالعميل المُحيل (تُحتسب المكافأة لاحقاً من مدفوعاته)
export async function convertLead(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const lead = await db.referralLead.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, status: true, name: true, company: true, phone: true, note: true, referrerId: true, referrer: { select: { accountManagerId: true } } } });
  if (!lead) return { error: GONE };
  if (lead.status === "CONVERTED") return { error: "تم تحويل هذا الترشيح من قبل" };
  const id = await db.$transaction(async (tx) => {
    const c = await tx.client.create({
      data: {
        name: lead.company ?? lead.name, phone: lead.phone, status: "LEAD", source: "توصية من عميل", referredById: lead.referrerId,
        accountManagerId: user.id, notes: [lead.company ? `جهة التواصل: ${lead.name}` : null, lead.note].filter(Boolean).join("\n") || null,
      },
      select: { id: true },
    });
    await tx.referralLead.update({ where: { id: lead.id }, data: { status: "CONVERTED", convertedClientId: c.id, handledById: user.id } });
    return c.id;
  });
  if (lead.referrer.accountManagerId && lead.referrer.accountManagerId !== user.id)
    await notify({ to: [lead.referrer.accountManagerId], actorId: user.id, kind: "CLIENT", href: `/clients/directory/${id}`, title: "تحوّل ترشيح من عميلك إلى عميل محتمل", body: lead.company ?? lead.name });
  revalidatePath(PATH);
  redirect(`/clients/directory/${id}`);
}

// المكافآت: الاعتماد والصرف والإلغاء (مدير العملاء أو مدير الحسابات)
export async function decideReward(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients");
  if (!can(user, "clients", "MANAGE") && !can(user, "accounts", "MANAGE")) return { error: "لا تملك صلاحية اعتماد المكافآت" };
  const id = String(fd.get("id") ?? "");
  const op = String(fd.get("op") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || undefined;
  const now = new Date();
  const from = op === "approve" ? ["PENDING"] : op === "pay" ? ["APPROVED"] : op === "cancel" ? ["PENDING", "APPROVED"] : null;
  if (!from) return { error: "إجراء غير صالح" };
  if (op === "cancel" && !note) return { error: "يرجى كتابة سبب الإلغاء" };
  const data =
    op === "approve" ? { status: "APPROVED" as const, decidedById: user.id, decidedAt: now, ...(note && { note }) }
    : op === "pay" ? { status: "PAID" as const, paidAt: now, ...(note && { note }) }
    : { status: "CANCELLED" as const, decidedById: user.id, decidedAt: now, note };
  const r = await db.referralReward.updateMany({ where: { id, status: { in: from as ("PENDING" | "APPROVED")[] } }, data });
  if (!r.count) return { error: "تغيّرت حالة المكافأة — حدّث الصفحة" };
  revalidatePath(PATH);
  return { success: op === "approve" ? "تم اعتماد المكافأة" : op === "pay" ? "تم تسجيل صرف المكافأة" : "تم إلغاء المكافأة" };
}

export async function saveReferralPolicyAction(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "MANAGE");
  const cur = await getReferralPolicy(db);
  const kind = fd.get("kind") === "PERCENT" ? "PERCENT" : "FIXED";
  const value = Number(fd.get("value"));
  if (!Number.isFinite(value) || value <= 0) return { error: "يرجى إدخال قيمة مكافأة صحيحة" };
  if (kind === "PERCENT" && value > 50) return { error: "النسبة لا تتجاوز 50%" };
  const next = parseReferralPolicy(JSON.stringify({
    enabled: fd.get("enabled") === "on", kind, value,
    maxReward: Number(fd.get("maxReward") || 0), minPaid: Number(fd.get("minPaid") || 0),
    portalText: String(fd.get("portalText") ?? "") || cur.portalText,
  }));
  await saveReferralPolicy(db, next);
  revalidatePath(PATH);
  return { success: "تم حفظ سياسة الإحالة — تُطبَّق على المكافآت التي تُستحق من الآن" };
}
