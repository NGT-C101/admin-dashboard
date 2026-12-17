"use server";

import type { SupplyCategory } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { countText } from "@/lib/hr";
import { managerUserOf, notify, sectionUsers } from "@/lib/notifications";
import { SUPPLY_CAT_LABELS, isLow, issuePlan, suggestQty, supplyRequestNumber } from "@/lib/office";
import { firstStatus, purchaseNumber } from "@/lib/purchases";

const SECTION = "admin-affairs";
const refresh = () => {
  revalidatePath("/admin-affairs/supplies");
  revalidatePath("/me/supplies");
  revalidatePath("/me");
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const intOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); if (v === "") return null; const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const PIECES: [string, string, string, string] = ["بند واحد", "بندان", "بنود", "بنداً"];

// ——— الأصناف والمخزون (الشؤون الإدارية) ———
export async function saveSupplyItem(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 80);
  if (!name || name.length < 2) return { error: "اكتب اسم الصنف" };
  const category = String(fd.get("category") ?? "STATIONERY") as SupplyCategory;
  if (!SUPPLY_CAT_LABELS[category]) return { error: "التصنيف غير صحيح" };
  const minStock = intOf(fd, "minStock"), reorderQty = intOf(fd, "reorderQty"), stock = intOf(fd, "stock");
  if ([minStock, reorderQty, stock].some((n) => Number.isNaN(n) || (n !== null && (n < 0 || n > 100000)))) return { error: "الكميات أرقام صحيحة موجبة" };
  if (await db.supplyItem.findFirst({ where: { name, ...(id ? { id: { not: id } } : {}) }, select: { id: true } })) return { error: "يوجد صنف بهذا الاسم" };
  const data = { name, category, unit: str(fd, "unit", 20) ?? "حبة", minStock: minStock ?? 0, reorderQty: reorderQty || null, location: str(fd, "location", 60) };
  if (id) await db.supplyItem.update({ where: { id }, data });
  else {
    const opening = stock ?? 0;
    await db.supplyItem.create({ data: { ...data, stock: opening, ...(opening ? { moves: { create: { kind: "IN", qty: opening, balance: opening, note: "رصيد افتتاحي", createdById: user.id } } } : {}) } });
  }
  refresh();
  return { success: id ? "تم الحفظ" : "أُضيف الصنف" };
}

export async function toggleSupplyItem(fd: FormData) {
  await requireSection(SECTION, "EDIT");
  const i = await db.supplyItem.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, active: true } });
  if (!i) return;
  await db.supplyItem.update({ where: { id: i.id }, data: { active: !i.active } });
  refresh();
}

// إضافة كمية (استلام) أو تسوية جرد (الرصيد الفعلي بعد العدّ)
export async function moveStock(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const id = String(fd.get("id"));
  const mode = fd.get("mode") === "count" ? "count" : "add";
  const n = intOf(fd, "qty");
  if (n === null || Number.isNaN(n) || n < 0 || n > 100000) return { error: "اكتب كمية صحيحة" };
  if (mode === "add" && n === 0) return { error: "اكتب الكمية المضافة" };
  const note = str(fd, "note", 200);
  const r = await db.$transaction(async (tx) => {
    const cur = await tx.supplyItem.findUnique({ where: { id }, select: { stock: true } });
    if (!cur) return null;
    const qty = mode === "add" ? n : n - cur.stock;
    if (qty === 0) return { qty: 0, balance: cur.stock };
    const up = await tx.supplyItem.update({ where: { id }, data: { stock: { increment: qty } }, select: { stock: true } });
    await tx.supplyMove.create({ data: { itemId: id, kind: mode === "add" ? "IN" : "ADJUST", qty, balance: up.stock, note: note ?? (mode === "count" ? "جرد" : null), createdById: user.id } });
    return { qty, balance: up.stock };
  });
  if (!r) return { error: "الصنف غير موجود" };
  refresh();
  return { success: r.qty === 0 ? "الرصيد مطابق — لا تسوية" : `الرصيد الآن ${r.balance}` };
}

// ——— طلبات الموظفين ———
export async function requestSupplies(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const items = await db.supplyItem.findMany({ where: { active: true }, select: { id: true } });
  const lines: { itemId: string; qty: number }[] = [];
  for (const i of items) {
    const q = intOf(fd, `q_${i.id}`);
    if (q === null || q === 0) continue;
    if (Number.isNaN(q) || q < 0 || q > 500) return { error: "الكميات أرقام صحيحة حتى 500" };
    lines.push({ itemId: i.id, qty: q });
  }
  if (!lines.length) return { error: "حدد كمية صنف واحد على الأقل" };
  if (lines.length > 40) return { error: "الحد الأقصى 40 صنفاً في الطلب" };
  const r = await db.supplyRequest.create({ data: { requesterId: user.id, note: str(fd, "note", 300), lines: { create: lines } } });
  const staff = (await sectionUsers(SECTION, "EDIT")).filter((u) => u !== user.id);
  if (staff.length) await notify({ to: staff, actorId: user.id, kind: "OFFICE", href: "/admin-affairs/supplies", title: `طلب مستلزمات ${supplyRequestNumber(r.number)} من ${user.name} (${countText(lines.length, PIECES)})` });
  refresh();
  return { success: `أُرسل الطلب ${supplyRequestNumber(r.number)}` };
}

export async function cancelSupplyRequest(fd: FormData) {
  const user = await requireUser();
  await db.supplyRequest.updateMany({ where: { id: String(fd.get("id")), requesterId: user.id, status: "PENDING" }, data: { status: "CANCELLED" } });
  refresh();
}

export async function issueSupplyRequest(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const r = await db.supplyRequest.findUnique({ where: { id: String(fd.get("id")) }, include: { lines: { include: { item: { select: { name: true } } } } } });
  if (!r || r.status !== "PENDING") return { error: "الطلب غير متاح" };
  const override = new Map<string, number>();
  for (const l of r.lines) {
    const v = intOf(fd, `i_${l.itemId}`);
    if (v === null) continue;
    if (Number.isNaN(v) || v < 0) return { error: "الكمية المصروفة رقم صحيح" };
    override.set(l.itemId, v);
  }
  const res = await db.$transaction(async (tx) => {
    const stock = new Map((await tx.supplyItem.findMany({ where: { id: { in: r.lines.map((l) => l.itemId) } }, select: { id: true, stock: true } })).map((i) => [i.id, i.stock]));
    const plan = issuePlan(r.lines, stock, override);
    let total = 0;
    for (const p of plan) {
      if (p.issued > 0) {
        // خصم مشروط بالرصيد حتى لا يصبح سالباً مع صرفين متزامنين
        const ok = await tx.supplyItem.updateMany({ where: { id: p.itemId, stock: { gte: p.issued } }, data: { stock: { decrement: p.issued } } });
        if (!ok.count) throw new Error("STOCK");
        const bal = (await tx.supplyItem.findUnique({ where: { id: p.itemId }, select: { stock: true } }))!.stock;
        await tx.supplyMove.create({ data: { itemId: p.itemId, kind: "OUT", qty: -p.issued, balance: bal, requestId: r.id, createdById: user.id } });
        total += p.issued;
      }
      await tx.supplyRequestLine.update({ where: { requestId_itemId: { requestId: r.id, itemId: p.itemId } }, data: { issued: p.issued } });
    }
    if (!total) throw new Error("EMPTY");
    await tx.supplyRequest.update({ where: { id: r.id }, data: { status: "ISSUED", decidedById: user.id, decidedAt: new Date() } });
    return plan;
  }).catch((e: Error) => e.message);
  if (typeof res === "string") return { error: res === "EMPTY" ? "لا يوجد رصيد لصرف أي صنف — ارفض الطلب أو أضف للمخزون" : res === "STOCK" ? "تغيّر الرصيد أثناء الصرف — أعد المحاولة" : "تعذّر الصرف" };
  const partial = res.some((p, i) => p.issued < r.lines[i].qty);
  if (r.requesterId !== user.id)
    await notify({ to: [r.requesterId], actorId: user.id, kind: "OFFICE", href: "/me/supplies", title: `تم صرف طلب المستلزمات ${supplyRequestNumber(r.number)}${partial ? " جزئياً" : ""} — استلمه من الشؤون الإدارية` });
  refresh();
  return { success: partial ? "صُرف جزئياً حسب المتوفر" : "تم الصرف" };
}

export async function rejectSupplyRequest(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const reason = str(fd, "reason", 300);
  if (!reason) return { error: "اكتب سبب الرفض" };
  const r = await db.supplyRequest.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, number: true, status: true, requesterId: true } });
  if (!r || r.status !== "PENDING") return { error: "الطلب غير متاح" };
  await db.supplyRequest.update({ where: { id: r.id }, data: { status: "REJECTED", rejectReason: reason, decidedById: user.id, decidedAt: new Date() } });
  if (r.requesterId !== user.id) await notify({ to: [r.requesterId], actorId: user.id, kind: "OFFICE", href: "/me/supplies", title: `تعذّر صرف طلب المستلزمات ${supplyRequestNumber(r.number)}`, body: reason });
  refresh();
  return { success: "رُفض الطلب" };
}

// طلب شراء لإعادة تعبئة الأصناف التي بلغت حد الطلب — يمر بمسار المشتريات المعتاد، وعند الاستلام تُضاف الكميات للمخزون
export async function restockPurchase(_p: FormState, _fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const low = (await db.supplyItem.findMany({ where: { active: true }, orderBy: { name: "asc" } })).filter(isLow);
  if (!low.length) return { success: "لا توجد أصناف بلغت حد الطلب" };
  const open = await db.purchaseItem.findMany({ where: { supplyItemId: { in: low.map((i) => i.id) }, purchase: { status: { in: ["PENDING_MANAGER", "PENDING_APPROVAL", "APPROVED"] } } }, select: { supplyItemId: true } });
  const pending = new Set(open.map((o) => o.supplyItemId));
  const need = low.filter((i) => !pending.has(i.id)).slice(0, 50);
  if (!need.length) return { success: "كل الأصناف الناقصة عليها طلب شراء مفتوح" };
  const status = await firstStatus(db, user.id);
  const p = await db.purchaseRequest.create({
    data: {
      title: "إعادة تعبئة المستلزمات المكتبية", justification: `أصناف بلغت حد إعادة الطلب: ${need.map((i) => i.name).join("، ")}`.slice(0, 2000),
      status, requestedById: user.id,
      items: { create: need.map((i, k) => ({ order: k, description: `${i.name} (${i.unit})`, quantity: Math.min(suggestQty(i), 1000), supplyItemId: i.id })) },
      events: { create: { userId: user.id, note: status === "PENDING_MANAGER" ? "قُدّم الطلب من مخزون المستلزمات وأُحيل للمدير المباشر" : "قُدّم الطلب من مخزون المستلزمات وأُحيل لاعتماد الشؤون الإدارية" } },
    },
  });
  const to = status === "PENDING_MANAGER" ? [await managerUserOf(user.id)] : (await sectionUsers(SECTION, "MANAGE")).filter((u) => u !== user.id);
  if (to.filter(Boolean).length)
    await notify({ to, actorId: user.id, kind: "PURCHASE", href: `/admin-affairs/procurement/${p.id}`, title: `طلب الشراء ${purchaseNumber(p.number)} من ${user.name} ${status === "PENDING_MANAGER" ? "بانتظار موافقتك" : "بانتظار اعتمادك"}`, body: p.title });
  redirect(`/admin-affairs/procurement/${p.id}`);
}
