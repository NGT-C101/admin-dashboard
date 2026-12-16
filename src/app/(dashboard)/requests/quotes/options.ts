import "server-only";
import { db } from "@/lib/db";
import { serviceCosts } from "@/lib/service-cost";
import { riyadhToday } from "@/lib/time";

// خيارات فورم عرض السعر: العملاء وشركاتهم + الخدمات مجمّعة حسب الجهة
export async function loadQuoteOptions(currentClientId?: string | null) {
  const [clients, services, prices, costs] = await Promise.all([
    db.client.findMany({
      where: { OR: [{ archivedAt: null }, ...(currentClientId ? [{ id: currentClientId }] : [])] },
      select: { id: true, name: true, companies: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
    db.serviceType.findMany({
      where: { active: true },
      orderBy: [{ govEntity: { order: "asc" } }, { order: "asc" }],
      select: { id: true, name: true, govEntity: { select: { name: true } } },
    }),
    db.clientPrice.findMany({ select: { clientId: true, serviceTypeId: true, price: true } }),
    serviceCosts(riyadhToday()),
  ]);
  // الأسعار الخاصة: عميل ← خدمة ← سعر
  const special: Record<string, Record<string, number>> = {};
  for (const p of prices) (special[p.clientId] ??= {})[p.serviceTypeId] = Number(p.price);
  return {
    clients,
    services: services.map((s) => ({ id: s.id, name: s.name, group: s.govEntity?.name ?? "خدمات عامة" })),
    special,
    costs,
  };
}
