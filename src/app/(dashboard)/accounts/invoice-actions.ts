"use server";

// الفواتير: مسودة ← إصدار برقم تسلسلي ثابت ← دفعات ← إشعار دائن للتصحيح أو الإلغاء
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { lockError } from "@/lib/period-lock";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { buyerSnapshot, getInvoiceSettings, isUniqueClash, nextInvoiceNumber, recalcInvoice, saveInvoiceSettings, sellerSnapshot } from "@/lib/invoice-data";
import { balanceOf, invoiceNumber, num, validVat } from "@/lib/invoices";
import { parseItems } from "@/lib/line-items";
import { notify } from "@/lib/notifications";
import { lineTotal, quoteTotals } from "@/lib/quotes";
import { DAY_MS, parseDateKey, riyadhToday } from "@/lib/time";
import { txInvoiceDraft } from "@/lib/tx-invoice";
import { submitToZatca, zatcaReadiness, type ClearOutcome } from "@/lib/zatca";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const headSchema = z.object({
  clientId: z.string().min(1, "يرجى اختيار العميل"),
  companyId: z.string().min(1, "يرجى اختيار الشركة (المشتري) — الفواتير للشركات فقط"),
  dueDate: z.string().regex(dateRe, "يرجى إدخال تاريخ الاستحقاق"),
  supplyDate: optionalText.refine((v) => v === null || dateRe.test(v), "تاريخ التوريد غير صحيح"),
  transactionId: optionalText,
  quoteId: optionalText,
  notes: optionalText,
});

const path = (id: string) => `/accounts/invoices/${id}`;
function refresh(id?: string) {
  revalidatePath("/accounts/invoices");
  revalidatePath("/accounts/payments");
  if (id) revalidatePath(path(id));
}

async function validate(fd: FormData) {
  const parsed = headSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { items, error } = parseItems(fd, 100);
  if (error) return { error };
  const h = parsed.data;
  const company = await db.company.findFirst({ where: { id: h.companyId, clientId: h.clientId }, select: { id: true } });
  if (!company) return { error: "الشركة المختارة لا تتبع هذا العميل" };
  if (h.transactionId && !(await db.transaction.findFirst({ where: { id: h.transactionId, company: { clientId: h.clientId } }, select: { id: true } }))) {
    return { error: "المعاملة المرتبطة لا تخص هذا العميل" };
  }
  const totals = quoteTotals(items!);
  if (totals.total <= 0) return { error: "إجمالي الفاتورة يجب أن يكون أكبر من صفر" };
  return {
    data: {
      clientId: h.clientId, companyId: h.companyId, transactionId: h.transactionId, quoteId: h.quoteId, notes: h.notes,
      dueDate: parseDateKey(h.dueDate), supplyDate: h.supplyDate ? parseDateKey(h.supplyDate) : null, ...totals,
    },
    items: items!.map((it, order) => ({ ...it, order, lineTotal: lineTotal(it) })),
  };
}

export async function createInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const v = await validate(fd);
  if ("error" in v) return { error: v.error };
  const inv = await db.invoice.create({ data: { ...v.data, createdById: user.id, items: { create: v.items } } });
  refresh();
  redirect(path(inv.id));
}

export async function updateInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id"));
  const inv = await db.invoice.findUnique({ where: { id } });
  if (!inv) return { error: "الفاتورة غير موجودة" };
  if (inv.status !== "DRAFT") return { error: "لا تُعدَّل الفاتورة بعد إصدارها؛ للتصحيح أصدر إشعاراً دائناً" };
  const v = await validate(fd);
  if ("error" in v) return { error: v.error };
  await db.$transaction([
    db.invoiceItem.deleteMany({ where: { invoiceId: id } }),
    db.invoice.update({ where: { id }, data: { ...v.data, items: { create: v.items } } }),
  ]);
  refresh(id);
  return { success: "تم حفظ المسودة" };
}

export async function deleteInvoice(fd: FormData) {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id"));
  const inv = await db.invoice.findUnique({ where: { id }, select: { status: true } });
  if (!inv || inv.status !== "DRAFT") return;
  await db.invoice.delete({ where: { id } });
  refresh();
  redirect("/accounts/invoices");
}

// الإصدار: رقم تسلسلي بلا فجوات + لقطة بيانات البائع والمشتري، ولا تعديل بعده
export async function issueInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  return issueDraft(String(fd.get("id")), user.id);
}

async function issueDraft(id: string, userId: string): Promise<FormState> {
  const inv = await db.invoice.findUnique({ where: { id }, include: { _count: { select: { items: true } } } });
  if (!inv) return { error: "الفاتورة غير موجودة" };
  if (inv.status !== "DRAFT") return { error: "الفاتورة صادرة بالفعل" };
  if (!inv._count.items || num(inv.total) <= 0) return { error: "لا يمكن إصدار فاتورة بلا بنود" };
  const seller = await sellerSnapshot();
  if (seller.missing.length) return { error: `أكمل بيانات المنشأة قبل إصدار الفواتير (${seller.missing.join("، ")}) من الإعدادات ← بيانات المنشأة` };
  if (!validVat(seller.snap.vat)) return { error: "الرقم الضريبي للمنشأة في الإعدادات غير صحيح (15 رقماً يبدأ وينتهي بـ 3)" };
  const buyer = await buyerSnapshot(inv.companyId);
  if (!buyer) return { error: "الشركة غير موجودة" };
  if (buyer.vat && !validVat(buyer.vat)) return { error: `الرقم الضريبي للشركة «${buyer.name}» غير صحيح — صحّحه من ملف الشركة` };
  const today = riyadhToday();
  if (inv.dueDate && inv.dueDate < today) return { error: "تاريخ الاستحقاق في الماضي — عدّله قبل الإصدار" };
  const locked = await lockError(today);
  if (locked) return { error: locked };
  const ready = await zatcaReadiness(inv.companyId);
  if (ready.problems.length) return { error: `لا يمكن الإصدار قبل استكمال متطلبات «فاتورة»: ${ready.problems.join(" — ")}` };

  for (let attempt = 0; ; attempt++) {
    try {
      const number = await db.$transaction(async (tx) => {
        const n = await nextInvoiceNumber(tx, "INVOICE");
        const done = await tx.invoice.updateMany({
          where: { id, status: "DRAFT" },
          data: { status: "ISSUED", number: n, issueDate: today, issuedAt: new Date(), issuedById: userId, seller: seller.snap, buyer },
        });
        if (!done.count) throw new Error("ALREADY");
        return n;
      });
      const z = await submitToZatca(id);
      refresh(id);
      return zatcaReply(z, `صدرت الفاتورة ${invoiceNumber("INVOICE", number)}`, "الفاتورة");
    } catch (e) {
      if (e instanceof Error && e.message === "ALREADY") return { error: "الفاتورة صادرة بالفعل" };
      if (!isUniqueClash(e) || attempt === 2) throw e;
    }
  }
}

// من صفحة المعاملة بضغطة واحدة: تُبنى الفاتورة من بنود عرض السعر المقبول أو من الخدمة والأتعاب،
// ثم تُحفظ مسودة أو تصدر مباشرة. لو تعذّر الإصدار تبقى المسودة لتصحيحها.
export async function invoiceFromTransaction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const txId = String(fd.get("transactionId") ?? "");
  const issue = fd.get("mode") === "issue";
  const d = await txInvoiceDraft(txId);
  if (!d) return { error: "المعاملة غير موجودة" };
  const txPath = `/requests/all/${txId}`;
  if (d.existing.some((e) => e.status !== "DRAFT")) return { error: "لهذه المعاملة فاتورة صادرة بالفعل — لتصحيحها أصدر إشعاراً دائناً أو مديناً من صفحة الفاتورة" };

  let id = d.existing.find((e) => e.status === "DRAFT")?.id;
  if (!id) {
    if (d.totals.total <= 0) return { error: "أتعاب المعاملة غير محددة — أدخل الأتعاب في المعاملة أو اختر «تعديل قبل الإصدار» لكتابة البنود" };
    const settings = await getInvoiceSettings();
    const inv = await db.invoice.create({
      data: {
        clientId: d.clientId, companyId: d.companyId, transactionId: d.transactionId, quoteId: d.quoteId, notes: settings.notes || null,
        dueDate: new Date(riyadhToday().getTime() + settings.dueDays * DAY_MS), ...d.totals, createdById: user.id,
        items: { create: d.items.map((it, order) => ({ ...it, order, lineTotal: lineTotal(it) })) },
      },
      select: { id: true },
    });
    id = inv.id;
  } else if (!issue) return { error: "توجد مسودة فاتورة لهذه المعاملة بالفعل" };

  revalidatePath(txPath);
  refresh(id);
  if (!issue) return { success: "حُفظت مسودة الفاتورة — راجعها ثم أصدرها" };
  const r = await issueDraft(id, user.id);
  revalidatePath(txPath);
  if (!r?.error) return r;
  return { error: r.error.includes("مسودة") ? r.error : `${r.error}. حُفظت الفاتورة مسودة ويمكن إصدارها بعد التصحيح.` };
}

const paySchema = z.object({
  id: z.string().min(1),
  amount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "المبلغ يجب أن يكون رقماً (مثال: 1500 أو 1500.50)"),
  paidOn: z.string().regex(dateRe, "يرجى إدخال تاريخ الدفع"),
  method: z.enum(["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"]),
  reference: optionalText,
  notes: optionalText,
});

export async function addPayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const parsed = paySchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const p = parsed.data;
  const inv = await db.invoice.findUnique({
    where: { id: p.id },
    include: { client: { select: { name: true, accountManagerId: true } }, transaction: { select: { assigneeId: true } } },
  });
  if (!inv || inv.status !== "ISSUED" || inv.kind !== "INVOICE") return { error: "تُسجَّل الدفعات على الفواتير الصادرة فقط" };
  const amount = Number(p.amount), bal = balanceOf(inv);
  if (amount <= 0) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  if (amount > bal + 0.001) return { error: `المبلغ أكبر من المتبقي على الفاتورة (${bal.toFixed(2)} ر.س)` };
  const paidOn = parseDateKey(p.paidOn);
  if (paidOn > riyadhToday()) return { error: "تاريخ الدفع لا يكون في المستقبل" };
  const locked = await lockError(paidOn);
  if (locked) return { error: locked };
  await db.$transaction(async (tx) => {
    await tx.invoicePayment.create({ data: { invoiceId: inv.id, amount, paidOn, method: p.method, reference: p.reference, notes: p.notes, receivedById: user.id } });
    await recalcInvoice(tx, inv.id);
  });
  const no = invoiceNumber(inv.kind, inv.number);
  if (Math.abs(amount - bal) < 0.005) {
    await notify({
      to: [inv.client.accountManagerId, inv.transaction?.assigneeId], actorId: user.id, kind: "ACCOUNTS", href: path(inv.id),
      title: `سُدِّدت الفاتورة ${no} بالكامل`, body: `${inv.client.name} — ${num(inv.total).toFixed(2)} ر.س`,
    });
  }
  refresh(inv.id);
  return { success: Math.abs(amount - bal) < 0.005 ? "تم تسجيل الدفعة — الفاتورة مدفوعة بالكامل" : "تم تسجيل الدفعة" };
}

export async function deletePayment(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const pay = await db.invoicePayment.findUnique({ where: { id: String(fd.get("paymentId")) } });
  if (!pay || (await lockError(pay.paidOn))) return; // دفعة داخل فترة مقفلة لا تُحذف
  await db.$transaction(async (tx) => {
    await tx.invoicePayment.delete({ where: { id: pay.id } });
    await recalcInvoice(tx, pay.invoiceId);
  });
  refresh(pay.invoiceId);
}

const creditSchema = z.object({
  id: z.string().min(1),
  reason: z.string().trim().min(5, "يرجى كتابة سبب الإشعار الدائن (5 أحرف على الأقل)"),
  mode: z.enum(["full", "amount"]),
  amount: optionalText,
});

// إشعار دائن: يُصدر فوراً برقم مستقل ويُخصم من رصيد الفاتورة الأصلية (كامل = إلغاء الفاتورة)
export async function createCreditNote(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const parsed = creditSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const c = parsed.data;
  const inv = await db.invoice.findUnique({ where: { id: c.id }, include: { items: { orderBy: { order: "asc" } } } });
  if (!inv || inv.status !== "ISSUED" || inv.kind !== "INVOICE") return { error: "الإشعار الدائن يكون على فاتورة صادرة فقط" };
  if (inv.zatcaStatus && inv.zatcaStatus !== "CLEARED") return { error: "لا يصدر إشعار على فاتورة لم تعتمدها «فاتورة» بعد" };
  const remaining = Math.round((num(inv.total) + num(inv.debited) - num(inv.credited)) * 100) / 100;
  if (remaining <= 0) return { error: "الفاتورة مُلغاة بالكامل بإشعارات دائنة سابقة" };

  let items: { description: string; quantity: number; unitPrice: number; serviceTypeId: string | null; order: number; lineTotal: number }[];
  if (c.mode === "full" && num(inv.credited) === 0 && num(inv.debited) === 0) {
    items = inv.items.map((it) => ({ description: it.description, quantity: num(it.quantity), unitPrice: num(it.unitPrice), serviceTypeId: it.serviceTypeId, order: it.order, lineTotal: num(it.lineTotal) }));
  } else {
    // مبلغ قبل الضريبة (الكامل بعد إشعار سابق = المتبقي القابل للإلغاء)
    const base = c.mode === "full" ? Math.round((remaining / (1 + num(inv.vatRate) / 100)) * 100) / 100 : Number(c.amount);
    if (c.mode === "amount" && !/^\d+(\.\d{1,2})?$/.test(c.amount ?? "")) return { error: "يرجى إدخال مبلغ التخفيض قبل الضريبة (مثال: 500)" };
    if (!(base > 0)) return { error: "يرجى إدخال مبلغ التخفيض قبل الضريبة (مثال: 500)" };
    items = [{ description: `تخفيض على الفاتورة ${invoiceNumber("INVOICE", inv.number)}: ${c.reason}`.slice(0, 300), quantity: 1, unitPrice: base, serviceTypeId: null, order: 0, lineTotal: base }];
  }
  const totals = quoteTotals(items, num(inv.vatRate));
  if (totals.total > remaining + 0.01) return { error: `قيمة الإشعار (${totals.total.toFixed(2)}) أكبر من المتبقي القابل للإلغاء (${remaining.toFixed(2)} ر.س شامل الضريبة)` };
  const seller = await sellerSnapshot();
  if (seller.missing.length) return { error: `أكمل بيانات المنشأة أولاً (${seller.missing.join("، ")})` };
  const ready = await zatcaReadiness(inv.companyId);
  if (ready.problems.length) return { error: `لا يمكن الإصدار قبل استكمال متطلبات «فاتورة»: ${ready.problems.join(" — ")}` };

  for (let attempt = 0; ; attempt++) {
    try {
      const cn = await db.$transaction(async (tx) => {
        const n = await nextInvoiceNumber(tx, "CREDIT_NOTE");
        const note = await tx.invoice.create({
          data: {
            kind: "CREDIT_NOTE", status: "ISSUED", number: n, originalId: inv.id, reason: c.reason,
            clientId: inv.clientId, companyId: inv.companyId, transactionId: inv.transactionId,
            issueDate: riyadhToday(), issuedAt: new Date(), issuedById: user.id, createdById: user.id,
            vatRate: inv.vatRate, ...totals, seller: seller.snap, buyer: inv.buyer ?? undefined,
            items: { create: items },
          },
        });
        await recalcInvoice(tx, inv.id);
        return note;
      });
      const z = await submitToZatca(cn.id);
      refresh(inv.id);
      revalidatePath(path(cn.id));
      return zatcaReply(z, `صدر الإشعار الدائن ${invoiceNumber("CREDIT_NOTE", cn.number)}`, "الإشعار الدائن");
    } catch (e) {
      if (!isUniqueClash(e) || attempt === 2) throw e;
    }
  }
}

// الإشعار المدين: مبلغ إضافي على فاتورة صادرة (خدمة إضافية، فرق سعر، رسوم لم تُحتسب) — يزيد المتبقي على الفاتورة
const debitSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().min(3, "يرجى وصف البند الإضافي").max(300),
  amount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "يرجى إدخال المبلغ قبل الضريبة (مثال: 250)"),
  reason: z.string().trim().min(5, "يرجى كتابة سبب الإشعار المدين (5 أحرف على الأقل)").max(300),
});

export async function createDebitNote(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const parsed = debitSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const base = Number(d.amount);
  if (!(base > 0)) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  const inv = await db.invoice.findUnique({ where: { id: d.id }, select: { id: true, kind: true, status: true, number: true, clientId: true, companyId: true, transactionId: true, vatRate: true, buyer: true, zatcaStatus: true } });
  if (!inv || inv.status !== "ISSUED" || inv.kind !== "INVOICE") return { error: "الإشعار المدين يكون على فاتورة صادرة فقط" };
  if (inv.zatcaStatus && inv.zatcaStatus !== "CLEARED") return { error: "لا يصدر إشعار على فاتورة لم تعتمدها «فاتورة» بعد" };
  const seller = await sellerSnapshot();
  if (seller.missing.length) return { error: `أكمل بيانات المنشأة أولاً (${seller.missing.join("، ")})` };
  const ready = await zatcaReadiness(inv.companyId);
  if (ready.problems.length) return { error: `لا يمكن الإصدار قبل استكمال متطلبات «فاتورة»: ${ready.problems.join(" — ")}` };
  const items = [{ description: d.description, quantity: 1, unitPrice: base, serviceTypeId: null, order: 0, lineTotal: base }];
  const totals = quoteTotals(items, num(inv.vatRate));

  for (let attempt = 0; ; attempt++) {
    try {
      const dn = await db.$transaction(async (tx) => {
        const n = await nextInvoiceNumber(tx, "DEBIT_NOTE");
        const note = await tx.invoice.create({
          data: {
            kind: "DEBIT_NOTE", status: "ISSUED", number: n, originalId: inv.id, reason: d.reason,
            clientId: inv.clientId, companyId: inv.companyId, transactionId: inv.transactionId,
            issueDate: riyadhToday(), issuedAt: new Date(), issuedById: user.id, createdById: user.id,
            vatRate: inv.vatRate, ...totals, seller: seller.snap, buyer: inv.buyer ?? undefined,
            items: { create: items },
          },
        });
        await recalcInvoice(tx, inv.id);
        return note;
      });
      const z = await submitToZatca(dn.id);
      refresh(inv.id);
      revalidatePath(path(dn.id));
      return zatcaReply(z, `صدر الإشعار المدين ${invoiceNumber("DEBIT_NOTE", dn.number)} وأُضيف ${totals.total.toFixed(2)} ر.س إلى المتبقي على الفاتورة`, "الإشعار المدين");
    } catch (e) {
      if (!isUniqueClash(e) || attempt === 2) throw e;
    }
  }
}

// رسالة الإصدار حسب رد «فاتورة»
function zatcaReply(z: ClearOutcome, issued: string, what: string): FormState {
  if (z.status === "SKIPPED") return { success: issued };
  if (z.status === "CLEARED") return { success: `${issued} واعتمدته منصة «فاتورة»` };
  if (z.status === "PENDING") return { success: `${issued} — لم يصل اعتماد «فاتورة» بعد (${z.message})، وستُعاد المحاولة تلقائياً. لا تُرسل ${what} للعميل قبل الاعتماد.` };
  return { error: `رفضت منصة «فاتورة» ${what}${what === "الفاتورة" ? " وأُعيدت مسودة للتصحيح" : " ولم يُعتمد"}: ${z.message}` };
}

// إعادة إرسال مستند معلّق يدوياً
export async function retryZatca(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id"));
  const inv = await db.invoice.findUnique({ where: { id }, select: { kind: true, number: true, originalId: true, zatcaStatus: true, status: true } });
  if (!inv || inv.status !== "ISSUED" || inv.zatcaStatus !== "PENDING") return { error: "المستند ليس بانتظار الاعتماد" };
  const z = await submitToZatca(id);
  refresh(id);
  if (inv.originalId) refresh(inv.originalId);
  return zatcaReply(z, `أُعيد إرسال ${invoiceNumber(inv.kind, inv.number)}`, inv.kind === "INVOICE" ? "الفاتورة" : inv.kind === "CREDIT_NOTE" ? "الإشعار الدائن" : "الإشعار المدين");
}

const settingsSchema = z.object({
  startNumber: z.coerce.number().int("رقم البداية يجب أن يكون رقماً صحيحاً").min(1).max(9999999),
  dueDays: z.coerce.number().int().min(0, "مدة السداد لا تكون سالبة").max(365, "مدة السداد بحد أقصى 365 يوماً"),
  notes: z.string().trim().max(1000, "الملاحظات بحد أقصى 1000 حرف"),
});

export async function saveInvoiceSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const parsed = settingsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const cur = await getInvoiceSettings();
  const issued = await db.invoice.count({ where: { kind: "INVOICE", status: "ISSUED" } });
  if (issued && parsed.data.startNumber !== cur.startNumber) return { error: "لا يتغير رقم البداية بعد إصدار أول فاتورة (التسلسل لا يُكسر)" };
  await saveInvoiceSettings({ ...parsed.data, overdueAlerts: fd.get("overdueAlerts") === "on", contractDrafts: fd.get("contractDrafts") === "on" });
  revalidatePath("/accounts/invoices/settings");
  return { success: "تم حفظ إعدادات الفواتير" };
}
