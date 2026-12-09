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
  const [clients, services, users] = await Promise.all([
    withClients ? db.client.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve(undefined),
    db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { order: "asc" } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { clients, services, users };
}
