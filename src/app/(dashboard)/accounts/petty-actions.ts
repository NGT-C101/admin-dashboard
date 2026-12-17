"use server";

// العهدة النقدية: إنشاء الصناديق، التغذية والإعادة (الحسابات)، تسجيل المصروف بإيصال (الأمين)، والاعتماد أو الرفض (الحسابات)
import { revalidatePath } from "next/cache";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { validVat } from "@/lib/invoices";
import { notify, sectionUsers } from "@/lib/notifications";
import { lockError, openDate, shiftNote } from "@/lib/period-lock";
import { fundBalances, fundSums, pettyNumber } from "@/lib/petty";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";

const moneyRe = /^\d+(\.\d{1,2})?$/;
const METHODS = ["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"] as const;
const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").trim().slice(0, max);
const money = (fd: FormData, k: string) => { const raw = str(fd, k, 20).replace(/[,\s]/g, ""); return moneyRe.test(raw) ? Number(raw) : NaN; };
const dateOf = (fd: FormData, k: string) => { const v = str(fd, k, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null; };

function refresh(fundId?: string) {
  revalidatePath("/accounts/petty-cash");
  if (fundId) revalidatePath(`/accounts/petty-cash/${fundId}`);
  revalidatePath("/me/petty-cash");
  revalidatePath("/me");
}
async function cashOf(fundId: string, limit: number) {
  return fundBalances(limit, (await fundSums(db, [fundId])).get(fundId)!).cash;
}

// ===== الصناديق (مدير الحسابات) =====
export async function saveFund(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 80);
  const custodianId = str(fd, "custodianId", 40);
  const limit = money(fd, "limit");
  if (name.length < 2) return { error: "يرجى كتابة اسم العهدة (مثال: عهدة المندوبين)" };
  if (!(limit > 0)) return { error: "يرجى إدخال سقف العهدة بالأرقام" };
  const custodian = await db.user.findFirst({ where: { id: custodianId, active: true }, select: { id: true } });
  if (!custodian) return { error: "يرجى اختيار أمين العهدة" };
  const data = { name, custodianId, limit, note: str(fd, "note") || null, active: id ? fd.get("active") === "on" : true };
  if (id) {
    const cur = await db.pettyFund.findUnique({ where: { id }, select: { id: true, custodianId: true, limit: true } });
    if (!cur) return { error: "العهدة غير موجودة" };
    if (!data.active && (await cashOf(id, Number(cur.limit))) !== 0) return { error: "لا تُوقف عهدة لدى أمينها نقدية — سجّل إعادة النقدية أولاً" };
    await db.pettyFund.update({ where: { id }, data });
    if (cur.custodianId !== custodianId) await notify({ to: [custodianId], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `أصبحت أميناً على العهدة النقدية «${name}»`, body: "سجّل مصروفاتها بإيصالاتها من «عهدتي النقدية»" });
  } else {
    await db.pettyFund.create({ data });
    await notify({ to: [custodianId], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `أصبحت أميناً على العهدة النقدية «${name}»`, body: "ستصلك التغذية من الحسابات، وتسجّل المصروفات بإيصالاتها من «عهدتي النقدية»" });
  }
  refresh(id || undefined);
  return { success: id ? "تم حفظ العهدة" : "تم إنشاء العهدة — سجّل تغذيتها الأولى" };
}

// ===== التغذية والإعادة (الحسابات) =====
export async function addPettyMove(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const fund = await db.pettyFund.findUnique({ where: { id: str(fd, "fundId", 40) }, select: { id: true, name: true, limit: true, active: true, custodianId: true } });
  if (!fund) return { error: "العهدة غير موجودة" };
  const kind = fd.get("kind") === "RETURN" ? "RETURN" : "FUND";
  const amount = money(fd, "amount");
  if (!(amount > 0)) return { error: "يرجى إدخال المبلغ بالأرقام" };
  const date = dateOf(fd, "date");
  if (!date) return { error: "يرجى إدخال التاريخ" };
  if (date > riyadhToday()) return { error: "التاريخ لا يكون في المستقبل" };
  const locked = await lockError(date);
  if (locked) return { error: locked };
  const method = (METHODS as readonly string[]).includes(str(fd, "method", 20)) ? (str(fd, "method", 20) as (typeof METHODS)[number]) : "BANK_TRANSFER";
  const cash = await cashOf(fund.id, Number(fund.limit));
  if (kind === "FUND" && !fund.active) return { error: "العهدة موقوفة" };
  if (kind === "RETURN" && Math.round(amount * 100) > cash) return { error: `المبلغ أكبر من النقدية لدى الأمين (${(cash / 100).toFixed(2)} ر.س)` };
  await db.pettyMove.create({ data: { fundId: fund.id, kind, amount, date, method, reference: str(fd, "reference", 100) || null, note: str(fd, "note") || null, createdById: user.id } });
  if (kind === "FUND") await notify({ to: [fund.custodianId], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `غُذّيت عهدتك النقدية «${fund.name}»`, body: `بمبلغ ${amount.toFixed(2)} ر.س` });
  refresh(fund.id);
  return { success: kind === "FUND" ? "سُجّلت التغذية" : "سُجّلت إعادة النقدية" };
}

export async function deletePettyMove(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const m = await db.pettyMove.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, fundId: true, date: true } });
  if (!m || (await lockError(m.date))) return; // داخل فترة مقفلة لا يُحذف
  await db.pettyMove.delete({ where: { id: m.id } });
  refresh(m.fundId);
}

// ===== مصروف من العهدة (الأمين، أو الحسابات نيابة عنه) =====
export async function submitPettySpend(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const fund = await db.pettyFund.findUnique({ where: { id: str(fd, "fundId", 40) }, select: { id: true, name: true, limit: true, active: true, custodianId: true } });
  if (!fund || (fund.custodianId !== user.id && !can(user, "accounts", "EDIT"))) return { error: "العهدة غير موجودة" };
  if (!fund.active) return { error: "العهدة موقوفة" };
  const date = dateOf(fd, "date");
  if (!date) return { error: "يرجى إدخال تاريخ المصروف" };
  if (date > riyadhToday()) return { error: "تاريخ المصروف لا يكون في المستقبل" };
  const amount = money(fd, "amount");
  if (!(amount > 0)) return { error: "يرجى إدخال المبلغ بالأرقام (مثال: 45.50)" };
  const vatRaw = str(fd, "vatAmount", 20);
  const vat = vatRaw ? money(fd, "vatAmount") : 0;
  if (Number.isNaN(vat)) return { error: "مبلغ الضريبة يجب أن يكون رقماً" };
  const supplierVat = str(fd, "supplierVat", 20) || null;
  if (vat > 0 && (!supplierVat || !validVat(supplierVat))) return { error: "ضريبة المدخلات تتطلب الرقم الضريبي الصحيح للمورد من فاتورته" };
  if (vat > amount * 0.15 / 1.15 + 0.05) return { error: "مبلغ الضريبة أكبر من 15% من المبلغ قبل الضريبة" };
  const category = str(fd, "category", 60), description = str(fd, "description");
  if (category.length < 2) return { error: "يرجى اختيار فئة المصروف" };
  if (description.length < 3) return { error: "يرجى كتابة وصف المصروف" };
  const ccId = str(fd, "costCenterId", 40) || null;
  if (ccId && !(await db.costCenter.findFirst({ where: { id: ccId, active: true }, select: { id: true } }))) return { error: "مركز التكلفة غير موجود" };
  const cash = await cashOf(fund.id, Number(fund.limit));
  if (Math.round(amount * 100) > cash) return { error: `المبلغ أكبر من النقدية المتبقية في العهدة (${(cash / 100).toFixed(2)} ر.س) — اطلب التعويض من الحسابات` };
  const file = fd.get("receipt");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى إرفاق صورة الإيصال أو الفاتورة" };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الإيصال يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "الإيصال يجب أن يكون PDF أو صورة" };
  const key = await saveFile(buf, kind.ext);
  let number: number;
  try {
    const s = await db.pettySpend.create({
      data: {
        fundId: fund.id, date, amount, vatAmount: vat, supplierVat, category, description, payee: str(fd, "payee", 120) || null, costCenterId: ccId, createdById: user.id,
        receipts: { create: { type: "OTHER", fileName: file.name.slice(0, 200) || `receipt.${kind.ext}`, mimeType: kind.mime, size: buf.length, storageKey: key, uploadedById: user.id } },
      },
      select: { number: true },
    });
    number = s.number;
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  await notify({ to: await sectionUsers("accounts", "MANAGE"), actorId: user.id, kind: "ACCOUNTS", href: `/accounts/petty-cash/${fund.id}`, title: `مصروف عهدة بانتظار الاعتماد ${pettyNumber(number)}`, body: `${fund.name} — ${description}` });
  refresh(fund.id);
  return { success: `سُجّل المصروف ${pettyNumber(number)} وأُرسل للحسابات للاعتماد` };
}

/** حذف المصروف قبل اعتماده (للأمين الذي سجّله أو مدير الحسابات) */
export async function deletePettySpend(fd: FormData) {
  const user = await requireUser();
  const s = await db.pettySpend.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, fundId: true, status: true, createdById: true, receipts: { select: { storageKey: true } } } });
  if (!s || s.status === "APPROVED" || (s.createdById !== user.id && !can(user, "accounts", "MANAGE"))) return;
  await db.pettySpend.delete({ where: { id: s.id } });
  await Promise.all(s.receipts.map((r) => deleteStoredFile(r.storageKey).catch(() => {})));
  refresh(s.fundId);
}

// ===== الاعتماد والرفض (الحسابات) =====
async function approveOne(id: string, userId: string) {
  const s = await db.pettySpend.findUnique({ where: { id }, include: { fund: { select: { name: true, custodianId: true } }, receipts: { select: { id: true } } } });
  if (!s || s.status !== "PENDING") return null;
  const on = await openDate(s.date); // مصروف بتاريخ داخل فترة مقفلة يُقيَّد في أول يوم مفتوح
  return db.$transaction(async (tx) => {
    const claim = await tx.pettySpend.updateMany({ where: { id: s.id, status: "PENDING" }, data: { status: "APPROVED", reviewedById: userId, reviewedAt: new Date() } });
    if (claim.count !== 1) return null;
    const e = await tx.expense.create({
      data: {
        date: on.date, category: s.category, description: s.description, payee: s.payee, amount: s.amount, vatAmount: s.vatAmount, supplierVat: s.supplierVat,
        invoiceRef: pettyNumber(s.number), method: "CASH", costCenterId: s.costCenterId, createdById: s.createdById, notes: `من العهدة النقدية «${s.fund.name}»${shiftNote(on.shiftedFrom)}`,
      },
      select: { id: true },
    });
    await tx.pettySpend.update({ where: { id: s.id }, data: { expenseId: e.id } });
    if (s.receipts.length) await tx.document.updateMany({ where: { id: { in: s.receipts.map((r) => r.id) } }, data: { expenseId: e.id } });
    return s;
  });
}

export async function reviewPettySpend(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const id = str(fd, "id", 40);
  if (fd.get("decision") === "reject") {
    const reason = str(fd, "reason");
    if (reason.length < 3) return { error: "يرجى كتابة سبب الرفض (يظهر للأمين)" };
    const s = await db.pettySpend.findUnique({ where: { id }, select: { id: true, number: true, fundId: true, createdById: true, status: true } });
    if (!s || s.status !== "PENDING") return { error: "سبقت مراجعة هذا المصروف" };
    await db.pettySpend.update({ where: { id }, data: { status: "REJECTED", rejectReason: reason, reviewedById: user.id, reviewedAt: new Date() } });
    await notify({ to: [s.createdById], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `رُفض مصروف العهدة ${pettyNumber(s.number)}`, body: `${reason} — يبقى المبلغ في عهدتك حتى تعيده أو تصحّح المصروف` });
    refresh(s.fundId);
    return { success: "رُفض المصروف" };
  }
  const s = await approveOne(id, user.id);
  if (!s) return { error: "سبقت مراجعة هذا المصروف" };
  await notify({ to: [s.createdById], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `اعتُمد مصروف العهدة ${pettyNumber(s.number)}`, body: s.description });
  refresh(s.fundId);
  revalidatePath("/accounts/expenses");
  return { success: `اعتُمد ${pettyNumber(s.number)} وسُجّل مصروفاً` };
}

/** اعتماد كل المعلّق في عهدة (عند التسوية الدورية) */
export async function approveAllPetty(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const fundId = str(fd, "fundId", 40);
  const pending = await db.pettySpend.findMany({ where: { fundId, status: "PENDING" }, select: { id: true }, orderBy: { date: "asc" } });
  let n = 0;
  const custodians = new Set<string>();
  for (const p of pending) { const s = await approveOne(p.id, user.id); if (s) { n++; custodians.add(s.createdById); } }
  if (n) await notify({ to: [...custodians], actorId: user.id, kind: "ACCOUNTS", href: "/me/petty-cash", title: `اعتُمدت ${n} من مصروفات عهدتك`, body: "يمكنك متابعتها من «عهدتي النقدية»" });
  refresh(fundId);
  revalidatePath("/accounts/expenses");
  return n ? { success: `اعتُمد ${n} مصروف — استخدم «تعويض العهدة» لإعادتها لسقفها` } : { error: "لا توجد مصروفات معلّقة" };
}

/** التراجع عن الاعتماد (مدير الحسابات): يحذف المصروف المسجّل ويعود المصروف معلّقاً */
export async function unapprovePettySpend(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const s = await db.pettySpend.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, fundId: true, status: true, expense: { select: { id: true, date: true } } } });
  if (!s || s.status !== "APPROVED") return;
  if (s.expense && (await lockError(s.expense.date))) return; // مقيَّد في فترة مقفلة
  await db.$transaction(async (tx) => {
    await tx.document.updateMany({ where: { pettySpendId: s.id }, data: { expenseId: null } });
    await tx.pettySpend.update({ where: { id: s.id }, data: { status: "PENDING", expenseId: null, reviewedById: null, reviewedAt: null } });
    if (s.expense) await tx.expense.delete({ where: { id: s.expense.id } });
  });
  refresh(s.fundId);
  revalidatePath("/accounts/expenses");
}
