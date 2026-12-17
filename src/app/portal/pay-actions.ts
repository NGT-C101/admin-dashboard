"use server";

// «ادفع الآن» من بوابة العميل: إنشاء رابط الدفع لدى المزوّد ثم التحويل إليه
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { portalClient } from "@/lib/client-portal";
import { startOnlinePayment } from "@/lib/online-pay";

export async function portalPayOnline(fd: FormData) {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) redirect("/");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  const r = await startOnlinePayment(client.id, String(fd.get("invoiceId") ?? ""), `${proto}://${host}`, token);
  if ("error" in r) redirect(`/portal/${token}/invoices?pay=err`);
  redirect(r.url);
}
