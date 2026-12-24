"use server";

// إرسال الفاتورة أو ملخص كشف الحساب للعميل بالإيميل (بهوية الشركة + رابط البوابة للاطلاع والسداد)
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { KIND_LABELS, balanceOf, invoiceNumber } from "@/lib/invoices";
import { appUrl, emailReady, sendEmail, validEmail } from "@/lib/messaging";

export async function emailInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  if (!emailReady()) return { error: "الإيميل غير مفعّل — من الإعدادات ← التواصل مع العملاء" };
  const inv = await db.invoice.findUnique({
    where: { id: String(fd.get("id") ?? "") },
    select: { id: true, kind: true, number: true, status: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true, client: { select: { id: true, name: true, email: true, portalToken: true } } },
  });
  if (!inv || inv.status !== "ISSUED") return { error: "الفاتورة غير صادرة بعد" };
  if (!validEmail(inv.client.email)) return { error: "لا يوجد إيميل صحيح للعميل — أضفه في ملف العميل" };
  const base = await appUrl();
  const no = invoiceNumber(inv.kind, inv.number), bal = balanceOf(inv);
  const r = await sendEmail(inv.client.email!, `${KIND_LABELS[inv.kind]} ${no}`, {
    title: `${KIND_LABELS[inv.kind]} رقم ${no}`,
    lines: [
      `السادة ${inv.client.name}،`,
      `نرفق لكم بيان ${KIND_LABELS[inv.kind]} رقم ${no} بتاريخ ${formatDate(inv.issueDate)}، بإجمالي ${formatSAR(inv.total)}.`,
      ...(inv.kind !== "CREDIT_NOTE" && bal > 0 ? [`المبلغ المتبقي: ${formatSAR(bal)}${inv.dueDate ? ` — تاريخ الاستحقاق ${formatDate(inv.dueDate)}` : ""}.`] : []),
      "شاكرين لكم ثقتكم.",
    ],
    button: base && inv.client.portalToken ? { label: "عرض الفاتورة والسداد", href: `${base}/portal/${inv.client.portalToken}/invoices` } : undefined,
    note: inv.client.portalToken ? "يمكنكم تحميل نسخة الفاتورة الضريبية من البوابة." : "للاستفسار يمكنكم الرد على هذه الرسالة.",
  }, { kind: "INVOICE", clientId: inv.client.id, refId: inv.id, actorId: user.id });
  return r.ok ? { success: "تم إرسال الفاتورة على إيميل العميل" } : { error: `لم تُرسل: ${r.error}` };
}

export async function emailStatement(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  if (!emailReady()) return { error: "الإيميل غير مفعّل — من الإعدادات ← التواصل مع العملاء" };
  const client = await db.client.findUnique({ where: { id: String(fd.get("clientId") ?? "") }, select: { id: true, name: true, email: true, portalToken: true } });
  if (!client) return { error: "العميل غير موجود" };
  if (!validEmail(client.email)) return { error: "لا يوجد إيميل صحيح للعميل — أضفه في ملف العميل" };
  const open = await db.invoice.findMany({ where: { clientId: client.id, status: "ISSUED", kind: { in: ["INVOICE", "DEBIT_NOTE"] } }, select: { total: true, paid: true, credited: true, debited: true, dueDate: true } });
  const owing = open.map(balanceOf).filter((b) => b > 0.009);
  const total = owing.reduce((s, b) => s + b, 0);
  const base = await appUrl();
  const r = await sendEmail(client.email!, "كشف الحساب", {
    title: "ملخص كشف الحساب",
    lines: [
      `السادة ${client.name}،`,
      total > 0 ? `إجمالي المستحق عليكم حتى ${formatDate(new Date())}: ${formatSAR(total)} على ${owing.length} ${owing.length === 1 ? "فاتورة" : "فواتير"}.` : "لا توجد مبالغ مستحقة عليكم حالياً — شكراً لالتزامكم.",
      "شاكرين لكم ثقتكم.",
    ],
    button: base && client.portalToken ? { label: "عرض الفواتير والسداد", href: `${base}/portal/${client.portalToken}/invoices` } : undefined,
    note: "للاستفسار يمكنكم الرد على هذه الرسالة.",
  }, { kind: "STATEMENT", clientId: client.id, actorId: user.id });
  return r.ok ? { success: "تم إرسال الملخص على إيميل العميل" } : { error: `لم يُرسل: ${r.error}` };
}
