import "server-only";
// عروض التجديد التلقائية: قبل انتهاء السجل أو الترخيص أو الإقامة بـ 30 يوماً تُجهَّز مسودة عرض سعر لكل عميل
// بالبنود التي لم تُفتح لها معاملة ولم تُعرض من قبل، وتصل لصاحب الملف ليراجع الأسعار ويرسلها. لا يُرسل شيء للعميل تلقائياً.
import { db } from "@/lib/db";
import { createDraftQuote } from "@/lib/renewal-quotes";
import { renewalPlan, serviceIdsFor } from "@/lib/renewals";
import { quoteNumber } from "@/lib/quotes";
import { DAY_MS, dateKey } from "@/lib/time";

export const AUTO_RENEWAL_DAYS = 30;
/** علامة في ملاحظات العرض تميّز المسودات الآلية (لقسم «يومي») */
export const AUTO_RENEWAL_NOTE = "عرض تجديد آلي";

export async function autoRenewalQuotes(today: Date, once: (key: string) => Promise<boolean>) {
  const limit = today.getTime() + AUTO_RENEWAL_DAYS * DAY_MS;
  const plan = (await renewalPlan({ months: 2, pastDays: 0 }))
    .filter((i) => i.kind !== "contract" && !i.openTx && i.due >= today && i.due.getTime() <= limit);
  if (!plan.length) return 0;
  const svc = await serviceIdsFor(plan);
  const admin = await db.user.findFirst({ where: { role: "ADMIN", active: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const byClient = Map.groupBy(plan, (i) => i.clientId);
  let made = 0;
  for (const [clientId, items] of byClient) {
    // بند واحد لا يُعرض آلياً إلا مرة لكل تاريخ انتهاء
    // ولا يُعرض ما سبق عرضه يدوياً من خطة التجديدات (عرض قائم بنفس البند)
    const quoted = await db.quoteItem.findMany({
      where: { quote: { clientId, status: { in: ["DRAFT", "SENT", "ACCEPTED"] }, createdAt: { gte: new Date(today.getTime() - 60 * DAY_MS) } }, OR: items.map((i) => ({ description: { startsWith: i.title } })) },
      select: { description: true },
    });
    const fresh = [];
    for (const i of items) {
      if (quoted.some((x) => x.description.startsWith(i.title))) continue;
      if (await once(`auto-renewal:${i.key}:${dateKey(i.due)}`)) fresh.push(i);
    }
    if (!fresh.length) continue;
    const managerId = fresh[0].managerId;
    const owner = managerId ?? admin?.id;
    if (!owner) continue;
    const special = await db.clientPrice.findMany({ where: { clientId }, select: { serviceTypeId: true, price: true } });
    const lines = [];
    for (const i of fresh) {
      const sid = svc(i);
      // السعر: سعر العميل الخاص، وإلا آخر سعر عُرض لهذه الخدمة في عرض مقبول
      const last = sid && !special.some((p) => p.serviceTypeId === sid)
        ? await db.quoteItem.findFirst({ where: { serviceTypeId: sid, quote: { status: "ACCEPTED" } }, orderBy: { quote: { issueDate: "desc" } }, select: { unitPrice: true } })
        : null;
      lines.push({ description: `${i.title} (ينتهي ${dateKey(i.due)})`, serviceTypeId: sid, quantity: 1, unitPrice: Number(special.find((p) => p.serviceTypeId === sid)?.price ?? last?.unitPrice ?? 0) });
    }
    const cos = new Set(fresh.map((i) => i.companyId));
    const q = await createDraftQuote({
      clientId, companyId: cos.size === 1 ? [...cos][0] : null, userId: owner,
      title: `تجديدات ${fresh[0].clientName}`, lines,
      notes: `${AUTO_RENEWAL_NOTE}: وثائق وتراخيص تنتهي خلال ${AUTO_RENEWAL_DAYS} يوماً. راجع الأسعار قبل الإرسال؛ البنود بلا سعر تُستكمل يدوياً.`,
    });
    made++;
    const { notify } = await import("./notifications");
    await notify({
      to: [owner], kind: "CLIENT", href: `/requests/quotes/${q.id}`,
      title: `مسودة عرض تجديد جاهزة للمراجعة: ${fresh[0].clientName} (${quoteNumber(q.number)})`,
      body: fresh.map((i) => i.title).join("، ").slice(0, 300),
    });
  }
  return made;
}
