// بوابة العميل: صفحة واحدة برابط سري (portalToken) تجمع معاملاته وفواتيره وتراخيصه وطلباته ورسائله
import "server-only";
import { Prisma } from "@prisma/client";
import { cache } from "react";
import { db } from "./db";
import { validPortalToken } from "./portal";

export const portalHref = (token: string, path = "") => `/portal/${token}${path}`;

// العميل صاحب الرابط (مع تسجيل آخر زيارة مرة كل ساعة على الأكثر)
export const portalClient = cache(async (token: string) => {
  if (!validPortalToken(token)) return null;
  const c = await db.client.findUnique({
    where: { portalToken: token },
    select: {
      id: true, name: true, phone: true, archivedAt: true, portalSeenAt: true, accountManagerId: true,
      accountManager: { select: { name: true } },
      companies: { orderBy: { name: "asc" }, select: { id: true, name: true } },
    },
  });
  if (!c || c.archivedAt) return null;
  if (!c.portalSeenAt || Date.now() - c.portalSeenAt.getTime() > 3600_000) {
    await db.client.update({ where: { id: c.id }, data: { portalSeenAt: new Date() } }).catch(() => {});
  }
  return c;
});

// المعاملات التي يراها العميل: غير السرية من شركاته
export const portalTxWhere = (clientId: string): Prisma.TransactionWhereInput => ({ company: { clientId }, confidential: false });

// العروض والعقود بانتظار قرار العميل (عرض مُرسل لم تنتهِ صلاحيته، وعقد طُلب توقيعه)
export async function portalPendingSign(clientId: string, today: Date) {
  const [quotes, contracts] = await Promise.all([
    db.quote.findMany({ where: { clientId, status: "SENT", validUntil: { gte: today } }, select: { id: true, number: true, title: true, validUntil: true } }),
    db.contract.findMany({ where: { clientId, signRequestedAt: { not: null }, clientSignedAt: null, cancelledAt: null, content: { not: Prisma.AnyNull } }, select: { id: true, number: true, title: true } }),
  ]);
  return { quotes, contracts, count: quotes.length + contracts.length };
}
