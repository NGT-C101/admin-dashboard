"use server";

// «ادفع الآن» من رابط QR الفاتورة: يتحقق من التوقيع ثم يفتح صفحة الدفع لدى المزوّد
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { siteOrigin, validPaySig } from "@/lib/invoice-paylink";
import { startOnlinePayment } from "@/lib/online-pay";

export async function payInvoiceLink(fd: FormData) {
  const id = String(fd.get("id") ?? ""), sig = String(fd.get("sig") ?? "");
  if (!validPaySig(id, sig)) redirect("/");
  const inv = await db.invoice.findUnique({ where: { id }, select: { clientId: true } });
  if (!inv?.clientId) redirect("/");
  const base = `${await siteOrigin()}/payi/${id}/${sig}`;
  const r = await startOnlinePayment(inv.clientId, id, "", "", { success: (op) => `${base}?op=${op}`, back: base });
  if ("error" in r) redirect(`/payi/${id}/${sig}?err=1`);
  redirect(r.url);
}
