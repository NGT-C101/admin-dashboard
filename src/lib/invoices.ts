// الفواتير: التسميات والأرقام والحالة الظاهرة ورمز QR (بلا اعتماد على الخادم)
import type { InvoiceKind, InvoiceStatus, PaymentMethod } from "@prisma/client";

type Money = number | string | { toString(): string } | null | undefined;
export const num = (v: Money) => Number(v?.toString() ?? 0);
const halalas = (v: Money) => Math.round(num(v) * 100);

export function invoiceNumber(kind: InvoiceKind, n: number | null) {
  if (n == null) return "مسودة";
  return `${KIND_PREFIX[kind]}-${String(n).padStart(4, "0")}`;
}
const KIND_PREFIX: Record<InvoiceKind, string> = { INVOICE: "INV", CREDIT_NOTE: "CN", DEBIT_NOTE: "DN" };
export const KIND_LABELS: Record<InvoiceKind, string> = { INVOICE: "فاتورة ضريبية", CREDIT_NOTE: "إشعار دائن", DEBIT_NOTE: "إشعار مدين" };
// أثر المستند على الإيراد والضريبة: الدائن يُخصم والمدين يُضاف
export const kindSign = (k: InvoiceKind | string) => (k === "CREDIT_NOTE" ? -1 : 1);

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK_TRANSFER: "تحويل بنكي", CASH: "نقداً", CARD: "بطاقة / مدى", CHEQUE: "شيك", OTHER: "أخرى",
};

// المتبقي على الفاتورة = الإجمالي + الإشعارات المدينة − المدفوع − الإشعارات الدائنة
export function balanceOf(i: { total: Money; paid: Money; credited: Money; debited?: Money }) {
  return (halalas(i.total) + halalas(i.debited) - halalas(i.paid) - halalas(i.credited)) / 100;
}

export type InvoiceView = "DRAFT" | "UNPAID" | "PARTIAL" | "OVERDUE" | "PAID" | "CREDITED" | "CREDIT_NOTE" | "DEBIT_NOTE";
export function invoiceView(
  i: { kind: InvoiceKind; status: InvoiceStatus; total: Money; paid: Money; credited: Money; debited?: Money; dueDate: Date | null },
  today: Date,
): InvoiceView {
  if (i.status === "DRAFT") return "DRAFT";
  if (i.kind === "CREDIT_NOTE") return "CREDIT_NOTE";
  if (i.kind === "DEBIT_NOTE") return "DEBIT_NOTE";
  const bal = balanceOf(i);
  if (bal <= 0) return halalas(i.credited) >= halalas(i.total) + halalas(i.debited) ? "CREDITED" : "PAID";
  if (i.dueDate && i.dueDate < today) return "OVERDUE";
  return num(i.paid) > 0 || num(i.credited) > 0 ? "PARTIAL" : "UNPAID";
}
export const VIEW_LABELS: Record<InvoiceView, string> = {
  DRAFT: "مسودة", UNPAID: "غير مدفوعة", PARTIAL: "مدفوعة جزئياً", OVERDUE: "متأخرة السداد",
  PAID: "مدفوعة", CREDITED: "ملغاة بإشعار دائن", CREDIT_NOTE: "إشعار دائن", DEBIT_NOTE: "إشعار مدين",
};
export const VIEW_STYLES: Record<InvoiceView, string> = {
  DRAFT: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  UNPAID: "bg-sky-50 text-sky-700 ring-sky-200",
  PARTIAL: "bg-amber-50 text-amber-800 ring-amber-200",
  OVERDUE: "bg-rose-50 text-rose-700 ring-rose-200",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CREDITED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
  CREDIT_NOTE: "bg-violet-50 text-violet-700 ring-violet-200",
  DEBIT_NOTE: "bg-orange-50 text-orange-700 ring-orange-200",
};

// الرقم الضريبي السعودي: 15 رقماً يبدأ وينتهي بـ 3
export const validVat = (v: string) => /^3\d{13}3$/.test(v);

// أعمار الديون حسب أيام التأخر عن تاريخ الاستحقاق
export const AGING_BUCKETS = [
  { key: "current", label: "غير مستحقة بعد" },
  { key: "d30", label: "1–30 يوماً" },
  { key: "d60", label: "31–60 يوماً" },
  { key: "d90", label: "61–90 يوماً" },
  { key: "d90p", label: "أكثر من 90 يوماً" },
] as const;
export type AgingKey = (typeof AGING_BUCKETS)[number]["key"];
export function agingKey(dueDate: Date | null, today: Date): AgingKey {
  if (!dueDate || dueDate >= today) return "current";
  const d = Math.floor((today.getTime() - dueDate.getTime()) / 86400000);
  return d <= 30 ? "d30" : d <= 60 ? "d60" : d <= 90 ? "d90" : "d90p";
}

// رمز QR للفاتورة (TLV بصيغة هيئة الزكاة والضريبة والجمارك، المرحلة الأولى):
// 1 اسم البائع، 2 الرقم الضريبي، 3 وقت الإصدار، 4 الإجمالي شامل الضريبة، 5 مبلغ الضريبة
export function zatcaQr(f: { seller: string; vat: string; time: Date; total: Money; vatAmount: Money }) {
  const enc = new TextEncoder();
  const parts = [f.seller, f.vat, f.time.toISOString().replace(/\.\d{3}Z$/, "Z"), num(f.total).toFixed(2), num(f.vatAmount).toFixed(2)];
  const bytes: number[] = [];
  parts.forEach((v, i) => {
    const b = enc.encode(v);
    bytes.push(i + 1, b.length, ...b);
  });
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// لقطة الطرفين المحفوظة مع الفاتورة عند إصدارها
export type PartySnapshot = { name: string; vat: string; cr: string; address: string; phone?: string; email?: string };
