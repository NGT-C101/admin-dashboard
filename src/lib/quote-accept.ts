// ما يترتب على قبول عرض السعر (من الموظف أو من العميل عبر البوابة):
// كسب الصفقات المفتوحة المرتبطة به وتفعيل العميل المحتمل، وتطبيق عرض التجديد على عقده
import "server-only";
import { revalidatePath } from "next/cache";
import { db } from "./db";

export async function afterQuoteAccepted(quoteId: string, userId: string) {
  const deals = await db.deal.findMany({ where: { quoteId, stage: { in: ["NEW", "CONTACTED", "PROPOSAL", "NEGOTIATION"] } } });
  for (const d of deals) {
    await db.$transaction([
      db.deal.update({ where: { id: d.id }, data: { stage: "WON", stageChangedAt: new Date(), closedAt: new Date() } }),
      db.dealStageLog.create({ data: { dealId: d.id, from: d.stage, to: "WON", byId: userId } }),
      db.client.updateMany({ where: { id: d.clientId, status: "LEAD" }, data: { status: "ACTIVE" } }),
    ]);
  }
  if (deals.length) revalidatePath("/clients/pipeline");
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { renewalOfId: true } });
  if (q?.renewalOfId) {
    const { applyRenewalAccepted } = await import("./renewal-quotes");
    await applyRenewalAccepted(quoteId);
    revalidatePath(`/clients/contracts/${q.renewalOfId}`);
  }
}
