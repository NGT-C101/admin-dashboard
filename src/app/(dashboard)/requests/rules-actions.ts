"use server";

// قواعد الأتمتة: إضافة وتعديل وإيقاف وحذف وترتيب (للإدارة الكاملة على المعاملات)
import type { RuleAction, RuleTrigger, TxPriority } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { ACTION_LABELS, ACTION_NEEDS, TRIGGER_LABELS } from "@/lib/tx-rule-labels";

const PRIORITIES = ["NORMAL", "HIGH", "URGENT"];
const page = "/requests/rules";

export async function saveRule(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "MANAGE");
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const name = s("name").slice(0, 80);
  const trigger = s("trigger") as RuleTrigger;
  const action = s("action") as RuleAction;
  if (name.length < 3) return { error: "يرجى إدخال اسم واضح للقاعدة" };
  if (!(trigger in TRIGGER_LABELS)) return { error: "يرجى اختيار الحدث" };
  if (!(action in ACTION_LABELS)) return { error: "يرجى اختيار الإجراء" };

  const timed = trigger === "OVERDUE" || trigger === "WAITING";
  const days = timed ? Number(s("days")) : null;
  if (timed && (!Number.isInteger(days) || days! < 1 || days! > 365)) return { error: "يرجى تحديد عدد الأيام (من 1 إلى 365)" };
  const stageId = trigger === "STAGE_CHANGED" ? s("stageId") || null : null;
  const serviceTypeId = s("serviceTypeId") || null;
  const govEntityId = s("govEntityId") || null;
  const priority = PRIORITIES.includes(s("priority")) ? (s("priority") as TxPriority) : null;

  const need = ACTION_NEEDS[action];
  const userId = need === "user" ? s("userId") || null : null;
  let value: string | null = null;
  if (need === "user" && !(userId && (await db.user.findFirst({ where: { id: userId, active: true }, select: { id: true } })))) return { error: "يرجى اختيار الموظف" };
  if (need === "priority") { value = s("priorityValue"); if (!PRIORITIES.includes(value)) return { error: "يرجى اختيار الأولوية الجديدة" }; }
  if (need === "text") { value = s("text").slice(0, 200); if (value.length < 2) return { error: "يرجى كتابة عنوان الخطوة" }; }
  if (need === "stage") {
    value = s("targetStageId");
    if (!value || !(await db.stage.findFirst({ where: { id: value, active: true }, select: { id: true } }))) return { error: "يرجى اختيار المرحلة المقصودة" };
    if (trigger === "STAGE_CHANGED" && (!stageId || stageId === value)) return { error: "النقل عند تغيير المرحلة يتطلب مرحلة محددة مختلفة عن المقصودة (منعاً للحلقات)" };
  }
  if (action === "NOTIFY_USER" || action === "NOTIFY_MANAGER") value = s("note").slice(0, 200) || null;

  const data = { name, trigger, days, stageId, serviceTypeId, govEntityId, priority, action, userId, value };
  const id = s("id");
  if (id) {
    const done = await db.txRule.updateMany({ where: { id }, data });
    if (!done.count) return { error: "القاعدة غير موجودة" };
  } else {
    if ((await db.txRule.count()) >= 50) return { error: "الحد الأقصى 50 قاعدة" };
    const last = await db.txRule.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
    await db.txRule.create({ data: { ...data, order: (last?.order ?? 0) + 1, createdById: user.id } });
  }
  revalidatePath(page);
  return { success: id ? "تم حفظ القاعدة" : "تمت إضافة القاعدة وهي مفعّلة الآن" };
}

export async function toggleRule(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const r = await db.txRule.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, active: true } });
  if (r) await db.txRule.update({ where: { id: r.id }, data: { active: !r.active } });
  revalidatePath(page);
}

export async function deleteRule(fd: FormData) {
  await requireSection("requests", "MANAGE");
  await db.txRule.deleteMany({ where: { id: String(fd.get("id")) } });
  revalidatePath(page);
}

// الترتيب يحدد أسبقية التنفيذ عند تطابق أكثر من قاعدة
export async function moveRule(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const list = await db.txRule.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = list.findIndex((r) => r.id === String(fd.get("id")));
  const j = i + (fd.get("dir") === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.$transaction(list.map((r, order) => db.txRule.update({ where: { id: r.id }, data: { order } })));
  revalidatePath(page);
}
