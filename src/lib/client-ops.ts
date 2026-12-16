import "server-only";
// أدوات مشتركة لعمليات العملاء (العمالة، الالتزامات، الفرص)
import { db } from "./db";

// أول خدمة نشطة في الكتالوج يحتوي اسمها إحدى الكلمات (لاقتراحها عند فتح معاملة)
export async function findServiceId(keywords: string[]) {
  for (const k of keywords) {
    const s = await db.serviceType.findFirst({ where: { active: true, name: { contains: k } }, orderBy: { order: "asc" }, select: { id: true } });
    if (s) return s.id;
  }
  return null;
}
export const RENEWAL_SERVICE_WORDS = { worker: ["تجديد الإقامة", "رخص العمل", "تجديد رخص"] };
// المعاملات المفتوحة (تمنع تكرار اقتراح التجديد)
export const OPEN_TX = { stage: { kind: "OPEN" as const } };

// خيارات نموذج الصفقة
export async function dealOptions(withClients = true) {
  const since = new Date(Date.now() - 400 * 86400000);
  const [clients, services, users, campaigns, events] = await Promise.all([
    withClients ? db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve(undefined),
    db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { order: "asc" } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // مصدر الصفقة: الحملات والفعاليات خلال آخر سنة تقريباً
    db.prCampaign.findMany({ where: { status: { not: "CANCELLED" }, startDate: { gte: since } }, select: { id: true, name: true }, orderBy: { startDate: "desc" } }),
    db.prEvent.findMany({ where: { status: { not: "CANCELLED" }, startAt: { gte: since } }, select: { id: true, title: true }, orderBy: { startAt: "desc" } }),
  ]);
  return { clients, services, users, campaigns, events: events.map((e) => ({ id: e.id, name: e.title })) };
}

// أكثر التصنيفات استخداماً (للفلترة والاقتراح)
export async function clientTags(limit = 30) {
  const rows = await db.$queryRaw<{ t: string; n: bigint }[]>`SELECT t, count(*) AS n FROM "Client", unnest(tags) AS t WHERE "archivedAt" IS NULL GROUP BY t ORDER BY n DESC, t LIMIT ${limit}`;
  return rows.map((r) => ({ tag: r.t, count: Number(r.n) }));
}
// خيارات نموذج العميل: العملاء (للإحالة) والتصنيفات
export async function clientFormOptions() {
  const [clients, tags] = await Promise.all([
    db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    clientTags(60),
  ]);
  return { clients, tagOptions: tags.map((t) => t.tag) };
}
