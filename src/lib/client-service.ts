// خدمة العملاء: شرائح الرسائل، المستندات المطلوبة لكل خدمة، استهلاك الباقات الشهرية
import "server-only";
import type { DocType, Prisma } from "@prisma/client";
import { BRAND } from "./brand";
import { contractState, whatsappLink } from "./clients";
import { clientCode } from "./crm";
import { db } from "./db";
import { DOC_TYPE_LABELS } from "./documents";
import { formatDate } from "./format";
import { type DocState, type TemplateVars } from "./client-service-labels";
import { DAY_MS, riyadhToday } from "./time";

// ===================== شريحة العملاء للرسائل =====================
export type SegmentFilter = { status?: string; tag?: string; manager?: string; city?: string; nitaqat?: string; cr?: string; vip?: string; q?: string };

export function segmentWhere(f: SegmentFilter): Prisma.ClientWhereInput {
  const and: Prisma.ClientWhereInput[] = [{ archivedAt: null }];
  if (f.status && ["ACTIVE", "INACTIVE", "LEAD"].includes(f.status)) and.push({ status: f.status as "ACTIVE" });
  if (f.tag) and.push({ tags: { has: f.tag } });
  if (f.manager === "none") and.push({ accountManagerId: null });
  else if (f.manager) and.push({ accountManagerId: f.manager });
  if (f.city) and.push({ city: f.city });
  if (f.vip === "1") and.push({ vip: true });
  if (f.nitaqat) and.push({ companies: { some: { nitaqat: f.nitaqat } } });
  const days = Number(f.cr);
  if (days > 0) and.push({ companies: { some: { crExpiry: { not: null, lt: new Date(Date.now() + days * DAY_MS) } } } });
  if (f.q) and.push({ OR: [{ name: { contains: f.q, mode: "insensitive" } }, { phone: { contains: f.q } }, { companies: { some: { name: { contains: f.q, mode: "insensitive" } } } }] });
  return { AND: and };
}

const SEG_SELECT = {
  id: true, number: true, name: true, phone: true, phone2: true, city: true,
  accountManager: { select: { name: true } },
  companies: { select: { id: true, name: true, crNumber: true, crExpiry: true, nitaqat: true }, orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.ClientSelect;
export type SegmentClient = Prisma.ClientGetPayload<{ select: typeof SEG_SELECT }>;

export async function segmentClients(f: SegmentFilter, take = 300) {
  return db.client.findMany({ where: segmentWhere(f), select: SEG_SELECT, orderBy: { name: "asc" }, take });
}

// الشركة الأنسب للرسالة: المطابقة للفلتر (سجل قارب على الانتهاء / نطاق) وإلا الأولى
export function pickCompany(c: SegmentClient, f: SegmentFilter, companyId?: string | null) {
  if (companyId) return c.companies.find((x) => x.id === companyId) ?? null;
  const days = Number(f.cr);
  if (days > 0) {
    const lim = Date.now() + days * DAY_MS;
    const m = c.companies.filter((x) => x.crExpiry && x.crExpiry.getTime() < lim).sort((a, b) => a.crExpiry!.getTime() - b.crExpiry!.getTime())[0];
    if (m) return m;
  }
  if (f.nitaqat) return c.companies.find((x) => x.nitaqat === f.nitaqat) ?? c.companies[0] ?? null;
  return c.companies[0] ?? null;
}

export function messageVars(c: SegmentClient, co: SegmentClient["companies"][number] | null): TemplateVars {
  return {
    اسم_العميل: c.name, رمز_العميل: clientCode(c.number), المدينة: c.city, مدير_الحساب: c.accountManager?.name,
    الشركة: co?.name, السجل_التجاري: co?.crNumber, انتهاء_السجل: co?.crExpiry ? formatDate(co.crExpiry) : null, النطاق: co?.nitaqat,
    اسم_منشأتنا: BRAND.company,
  };
}

export function waText(phone: string | null | undefined, text: string) {
  const base = whatsappLink(phone);
  return base ? `${base}?text=${encodeURIComponent(text)}` : null;
}

// ===================== المستندات المطلوبة لكل خدمة =====================
export type DocCheck = { type: DocType; label: string; state: DocState; expiresAt: Date | null };

// حالة كل مستند مطلوب لشركة (يُقبل مستند الشركة أو مستند العميل نفسه)
export async function docReadiness(companyId: string, required: DocType[]): Promise<DocCheck[]> {
  if (!required.length) return [];
  const co = await db.company.findUnique({ where: { id: companyId }, select: { clientId: true } });
  if (!co) return [];
  const docs = await db.document.findMany({
    where: { type: { in: required }, OR: [{ companyId }, { clientId: co.clientId }] },
    select: { type: true, expiresAt: true },
  });
  const today = riyadhToday();
  return required.map((type) => {
    const mine = docs.filter((d) => d.type === type);
    const valid = mine.find((d) => !d.expiresAt || d.expiresAt >= today);
    const last = mine.sort((a, b) => (b.expiresAt?.getTime() ?? 0) - (a.expiresAt?.getTime() ?? 0))[0];
    return { type, label: DOC_TYPE_LABELS[type], state: valid ? "ok" : mine.length ? "expired" : "missing", expiresAt: valid?.expiresAt ?? last?.expiresAt ?? null };
  });
}

// أنواع المستندات السارية لكل شركة (للتلميح الفوري في نموذج المعاملة)
export async function validDocTypesByCompany(companyIds: string[]) {
  const cos = await db.company.findMany({ where: { id: { in: companyIds } }, select: { id: true, clientId: true } });
  const today = riyadhToday();
  const docs = await db.document.findMany({
    where: { OR: [{ companyId: { in: companyIds } }, { clientId: { in: cos.map((c) => c.clientId) } }], AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gte: today } }] }] },
    select: { type: true, companyId: true, clientId: true },
  });
  const out: Record<string, DocType[]> = {};
  for (const c of cos) out[c.id] = [...new Set(docs.filter((d) => d.companyId === c.id || d.clientId === c.clientId).map((d) => d.type))];
  return out;
}

export function docsRequestText(d: { clientName: string; companyName: string; serviceName?: string | null; items: DocCheck[] }) {
  const lines = [
    "السلام عليكم ورحمة الله وبركاته،",
    `الأستاذ/ة ${d.clientName} المحترم/ة،`,
    `${d.serviceName ? `لإتمام خدمة «${d.serviceName}»` : "لاستكمال ملفكم"} لـ ${d.companyName}، نرجو تزويدنا بالمستندات التالية:`,
    ...d.items.map((x, i) => `${i + 1}. ${x.label}${x.state === "expired" ? " (المرفوع لدينا منتهي الصلاحية)" : ""}`),
    "",
    "يمكنكم إرسالها بالرد على هذه الرسالة.",
    `مع تحيات فريق ${BRAND.company}`,
  ];
  return lines.join("\n");
}

// ===================== الباقات الشهرية =====================
export type PackageUsage = { contractId: string; clientId: string; title: string; quota: number; used: number; pct: number; companyId: string | null };

// استهلاك الباقات السارية هذا الشهر = معاملات شركات العقد (غير الملغاة) المنشأة منذ بداية الشهر
export async function packageUsage(where: Prisma.ContractWhereInput = {}): Promise<PackageUsage[]> {
  const contracts = await db.contract.findMany({
    where: { ...where, type: "MONTHLY", monthlyQuota: { gt: 0 }, cancelledAt: null },
    select: { id: true, clientId: true, companyId: true, title: true, monthlyQuota: true, startDate: true, endDate: true, cancelledAt: true },
  });
  const live = contracts.filter((c) => ["active", "ending"].includes(contractState(c)));
  if (!live.length) return [];
  const t = riyadhToday();
  const start = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3 * 3600000);
  const txs = await db.transaction.findMany({
    where: { createdAt: { gte: start }, stage: { kind: { not: "CANCELLED" } }, company: { clientId: { in: live.map((c) => c.clientId) } } },
    select: { companyId: true, company: { select: { clientId: true } } },
  });
  return live.map((c) => {
    const used = txs.filter((x) => (c.companyId ? x.companyId === c.companyId : x.company.clientId === c.clientId)).length;
    return { contractId: c.id, clientId: c.clientId, companyId: c.companyId, title: c.title, quota: c.monthlyQuota!, used, pct: Math.round((used / c.monthlyQuota!) * 100) };
  });
}

// السعر الخاص للعميل في خدمة (إن وُجد)
export async function clientPriceMap(clientId: string) {
  const rows = await db.clientPrice.findMany({ where: { clientId }, select: { serviceTypeId: true, price: true } });
  return Object.fromEntries(rows.map((r) => [r.serviceTypeId, Number(r.price)]));
}

// بعد إنشاء معاملة: تنبيه مدير الحساب عند بلوغ 80% من الباقة أو تجاوزها (مرة عند كل عتبة)
export async function checkPackageAfterTx(companyId: string, actorId: string) {
  const co = await db.company.findUnique({ where: { id: companyId }, select: { clientId: true, client: { select: { name: true, accountManagerId: true } } } });
  if (!co) return;
  const usage = (await packageUsage({ clientId: co.clientId })).filter((u) => !u.companyId || u.companyId === companyId);
  for (const u of usage) {
    const warnAt = Math.ceil(u.quota * 0.8);
    const msg = u.used === u.quota + 1 ? `تجاوز ${co.client.name} باقته الشهرية (${u.used} معاملة هذا الشهر، والباقة تشمل ${u.quota})`
      : u.used === warnAt && warnAt < u.quota ? `استهلك ${co.client.name} ${u.used} من ${u.quota} معاملة في باقته هذا الشهر` : null;
    if (!msg) continue;
    const { notify, sectionUsers } = await import("./notifications");
    const to = co.client.accountManagerId ? [co.client.accountManagerId] : await sectionUsers("clients", "MANAGE");
    await notify({ to, actorId, kind: "CLIENT", href: `/clients/contracts/${u.contractId}`, title: msg, body: u.title });
  }
}
