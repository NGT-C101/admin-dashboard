// بوابة العميل: صفحة واحدة برابط سري (portalToken) تجمع معاملاته وفواتيره وتراخيصه وطلباته ورسائله
import "server-only";
import { Prisma } from "@prisma/client";
import { cache } from "react";
import { db } from "./db";
import { validPortalToken } from "./portal";
import { WALLET_DOC_TYPES, licenseWallet, pendingFor, splitClientUploads } from "./license-wallet";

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

// محفظة تراخيص كل منشأة للعميل: النسخ المعتمدة فقط، والوثائق المرفوعة منه بانتظار مراجعتنا
export async function portalWallets(companyIds: string[], today: Date) {
  const cos = await db.company.findMany({
    where: { id: { in: companyIds } }, orderBy: { name: "asc" },
    include: {
      compliance: true,
      documents: { where: { type: { in: WALLET_DOC_TYPES }, handoffId: null, OR: [{ transactionId: null }, { transaction: { confidential: false } }] }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, createdAt: true } },
    },
  });
  return cos.map((co) => {
    const { verified, pending } = splitClientUploads(co, co.compliance, co.documents, today);
    const w = licenseWallet(co, co.compliance, verified, today);
    const cards = w.cards.map((c) => ({ ...c, pending: pendingFor(c.key, pending) }));
    const used = new Set(cards.map((c) => c.pending?.id).filter(Boolean));
    return { co: { id: co.id, name: co.name }, w: { ...w, cards }, pendingOther: pending.filter((d) => !used.has(d.id)) };
  });
}

// شعار العميل نفسه أو شعار أول منشأة له (لترحيب البوابة)
export async function portalLogoKey(clientId: string) {
  const c = await db.client.findUnique({ where: { id: clientId }, select: { logoKey: true, companies: { where: { logoKey: { not: null } }, orderBy: { name: "asc" }, take: 1, select: { logoKey: true } } } });
  return c?.logoKey ?? c?.companies[0]?.logoKey ?? null;
}
