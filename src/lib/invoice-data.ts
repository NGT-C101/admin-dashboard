// الفواتير على الخادم: الإعدادات، تخصيص الرقم التسلسلي، إعادة احتساب المدفوع، المعاملات الجاهزة للفوترة
import "server-only";
import type { InvoiceKind, Prisma, PrismaClient } from "@prisma/client";
import { getCompanyProfile } from "./company";
import { db } from "./db";
import type { PartySnapshot } from "./invoices";

export type InvoiceSettings = {
  startNumber: number; // رقم أول فاتورة في المنصة (لإكمال تسلسل النظام السابق)
  dueDays: number; // مدة السداد الافتراضية بالأيام
  notes: string; // ملاحظات افتراضية تظهر في الفاتورة
  overdueAlerts: boolean; // تنبيه الحسابات بالفواتير المتأخرة والمعاملات الجاهزة للفوترة
  contractDrafts: boolean; // إنشاء مسودات فواتير الباقات الشهرية والعقود السنوية تلقائياً
};
export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  startNumber: 1, dueDays: 7, overdueAlerts: true, contractDrafts: true,
  notes: "يرجى السداد بالتحويل إلى الحساب البنكي الموضح، وذكر رقم الفاتورة في وصف التحويل.",
};
const KEY = "invoice-settings";

export async function getInvoiceSettings(): Promise<InvoiceSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT_INVOICE_SETTINGS, ...JSON.parse(row.value) } : DEFAULT_INVOICE_SETTINGS; } catch { return DEFAULT_INVOICE_SETTINGS; }
}
export async function saveInvoiceSettings(s: InvoiceSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

type Tx = Prisma.TransactionClient | PrismaClient;

// الرقم التالي لكل نوع (الفواتير والإشعارات الدائنة تسلسلان مستقلان) — يُستدعى داخل معاملة قاعدة بيانات
export async function nextInvoiceNumber(tx: Tx, kind: InvoiceKind) {
  const [{ _max }, s] = await Promise.all([tx.invoice.aggregate({ where: { kind }, _max: { number: true } }), getInvoiceSettings()]);
  const start = kind === "INVOICE" ? Math.max(1, s.startNumber) : 1;
  return Math.max(start, (_max.number ?? 0) + 1);
}
export const isUniqueClash = (e: unknown) => typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002";

// إعادة احتساب المدفوع والمخصوم بإشعارات دائنة من السجلات (مصدر الحقيقة)
export async function recalcInvoice(tx: Tx, id: string) {
  const [p, c, d] = await Promise.all([
    tx.invoicePayment.aggregate({ where: { invoiceId: id }, _sum: { amount: true } }),
    tx.invoice.aggregate({ where: { originalId: id, kind: "CREDIT_NOTE", status: "ISSUED" }, _sum: { total: true } }),
    tx.invoice.aggregate({ where: { originalId: id, kind: "DEBIT_NOTE", status: "ISSUED" }, _sum: { total: true } }),
  ]);
  await tx.invoice.update({ where: { id }, data: { paid: p._sum.amount ?? 0, credited: c._sum.total ?? 0, debited: d._sum.total ?? 0 } });
}

// بيانات الطرفين لحظة الإصدار
export async function sellerSnapshot(): Promise<{ snap: PartySnapshot; missing: string[] }> {
  const p = await getCompanyProfile();
  const missing = [!p.legalName && "الاسم القانوني", !p.vatNumber && "الرقم الضريبي", !p.address && "العنوان"].filter(Boolean) as string[];
  return { snap: { name: p.legalName, vat: p.vatNumber, cr: p.crNumber, address: p.address, phone: p.phone, email: p.email }, missing };
}
export async function buyerSnapshot(companyId: string): Promise<PartySnapshot | null> {
  const c = await db.company.findUnique({
    where: { id: companyId },
    select: { name: true, vatNumber: true, unifiedNumber: true, crNumber: true, nationalAddress: true, city: true, streetName: true, buildingNumber: true, district: true, postalCode: true },
  });
  if (!c) return null;
  const street = [c.buildingNumber, c.streetName].filter(Boolean).join(" ");
  const address = [street, c.district, [c.city, c.postalCode].filter(Boolean).join(" "), c.nationalAddress].filter(Boolean).join("، ");
  return { name: c.name, vat: c.vatNumber ?? "", cr: c.unifiedNumber ?? c.crNumber ?? "", address };
}

// المعاملات المنجزة بأتعاب ولم تصدر لها فاتورة (أو أُلغيت فاتورتها كاملة بإشعار دائن)
export function readyToBillWhere(): Prisma.TransactionWhereInput {
  return {
    stage: { kind: "DONE" },
    fee: { gt: 0 },
    invoices: { none: { kind: "INVOICE" } },
  };
}
