import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma, type ZatcaDevice } from "@prisma/client";
import { getCompanyProfile } from "../company";
import { db } from "../db";
import { recalcInvoice } from "../invoice-data";
import { invoiceNumber, num, validVat } from "../invoices";
import { dateKey } from "../time";
import { certFromToken, clearInvoice, complianceCheck, complianceCsid, CSR_TEMPLATE, productionCsid, ZatcaHttpError, type Csid, type ZatcaEnv, type ZMessage, type ZResult } from "./api";
import { buildCsr, newKeyPair } from "./der";
import { FIRST_PIH, qrFromXml, readCert, signInvoice, type ZAddress, type ZInvoiceInput, type ZKind, type ZParty } from "./xml";

// ── الإعدادات (غير سرية) ─────────────────────────────────────────────
export type ZatcaSettings = ZAddress & {
  enabled: boolean; // تفعيل الاعتماد المسبق عند الإصدار
  env: ZatcaEnv;
  branchName: string;
  industry: string;
};
export const DEFAULT_ZATCA: ZatcaSettings = {
  enabled: false, env: "sandbox", branchName: "الفرع الرئيسي", industry: "خدمات",
  street: "", building: "", district: "", city: "", postal: "", additional: "",
};
const KEY = "zatca-settings";
export const ENV_LABELS: Record<ZatcaEnv, string> = { sandbox: "بيئة المطورين (تجريبية)", simulation: "بيئة المحاكاة", production: "البيئة الفعلية" };

export async function getZatcaSettings(): Promise<ZatcaSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT_ZATCA, ...JSON.parse(row.value) } : DEFAULT_ZATCA; } catch { return DEFAULT_ZATCA; }
}
export async function saveZatcaSettings(s: ZatcaSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

// ── تشفير المفاتيح والأسرار في قاعدة البيانات (AES-256-GCM بمفتاح مشتق من SESSION_SECRET) ──
function aesKey() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET غير مضبوط");
  return createHash("sha256").update(`ngt-zatca:${s}`).digest();
}
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", aesKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}
export function unseal(sealed: string): string {
  const [, iv, tag, body] = sealed.split(".");
  const d = createDecipheriv("aes-256-gcm", aesKey(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
}

// ── التحقق من البيانات ──────────────────────────────────────────────
const addressMissing = (a: Partial<ZAddress>) =>
  [
    !a.street?.trim() && "اسم الشارع",
    !/^\d{4}$/.test(a.building ?? "") && "رقم المبنى (4 أرقام)",
    !a.district?.trim() && "الحي",
    !a.city?.trim() && "المدينة",
    !/^\d{5}$/.test(a.postal ?? "") && "الرمز البريدي (5 أرقام)",
  ].filter(Boolean) as string[];

export async function sellerParty(s?: ZatcaSettings): Promise<{ party: ZParty & { crn: string }; missing: string[] }> {
  const z = s ?? (await getZatcaSettings());
  const p = await getCompanyProfile();
  const missing = [
    !p.legalName && "الاسم القانوني",
    !validVat(p.vatNumber) && "الرقم الضريبي",
    !p.crNumber && "رقم السجل التجاري",
    ...addressMissing(z),
  ].filter(Boolean) as string[];
  return {
    party: { name: p.legalName, vat: p.vatNumber, crn: p.crNumber, street: z.street, building: z.building, district: z.district, city: z.city, postal: z.postal, additional: z.additional || undefined },
    missing,
  };
}

export async function buyerParty(companyId: string): Promise<{ party: ZParty; missing: string[]; name: string }> {
  const c = await db.company.findUnique({
    where: { id: companyId },
    select: { name: true, vatNumber: true, crNumber: true, unifiedNumber: true, streetName: true, buildingNumber: true, district: true, city: true, postalCode: true },
  });
  if (!c) return { party: { name: "", street: "", building: "", district: "", city: "", postal: "" }, missing: ["الشركة غير موجودة"], name: "" };
  const party: ZParty = {
    name: c.name, vat: c.vatNumber || undefined,
    idScheme: c.crNumber ? "CRN" : c.unifiedNumber ? "700" : undefined, id: c.crNumber ?? c.unifiedNumber ?? undefined,
    street: c.streetName ?? "", building: c.buildingNumber ?? "", district: c.district ?? "", city: c.city ?? "", postal: c.postalCode ?? "",
  };
  const missing = addressMissing(party);
  if (!party.vat && !party.id) missing.unshift("الرقم الضريبي أو رقم السجل التجاري");
  return { party, missing, name: c.name };
}

export async function activeDevice(env?: ZatcaEnv) {
  const e = env ?? (await getZatcaSettings()).env;
  return db.zatcaDevice.findFirst({ where: { env: e, status: "ACTIVE" }, orderBy: { activatedAt: "desc" } });
}

/** هل الإصدار يمر عبر «فاتورة»؟ وما الناقص قبل الإصدار */
export async function zatcaReadiness(companyId: string): Promise<{ on: boolean; problems: string[] }> {
  const s = await getZatcaSettings();
  if (!s.enabled) return { on: false, problems: [] };
  const problems: string[] = [];
  if (!(await activeDevice(s.env))) problems.push("لم يُربط جهاز الفوترة بمنصة «فاتورة» بعد (الحسابات ← الفواتير ← الربط مع فاتورة)");
  const seller = await sellerParty(s);
  if (seller.missing.length) problems.push(`بيانات المنشأة ناقصة: ${seller.missing.join("، ")}`);
  const buyer = await buyerParty(companyId);
  if (buyer.missing.length) problems.push(`بيانات الشركة «${buyer.name}» ناقصة في ملفها: ${buyer.missing.join("، ")}`);
  return { on: true, problems };
}

// ── ربط الجهاز (Onboarding) ───────────────────────────────────────────
// بتوقيت السعودية (UTC+3)
const riyadhIso = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 19);
const riyadhTime = (d: Date) => riyadhIso(d).slice(11);
const signingNow = () => riyadhIso(new Date());

function httpMessage(e: unknown): string {
  if (e instanceof ZatcaHttpError) {
    let msg = e.body.slice(0, 300);
    try {
      const j = JSON.parse(e.body);
      msg = j.errors?.map((x: { message?: string; code?: string }) => x.message ?? x.code).join("، ") || j.message || j.dispositionMessage || msg;
    } catch { /* نص */ }
    return `ردّت الهيئة (${e.httpStatus}): ${msg}`;
  }
  if (e instanceof Error && (e.name === "TimeoutError" || /fetch failed|ENOTFOUND|ECONN/.test(e.message + String(e.cause ?? "")))) return "تعذّر الاتصال بمنصة «فاتورة» — أعد المحاولة لاحقاً";
  return e instanceof Error ? e.message : String(e);
}
const msgList = (r: ZResult) => [...r.errors, ...r.warnings].map((m) => `${m.code ?? ""}: ${m.message ?? ""}`).join(" | ");

export type OnboardResult = { ok: boolean; message: string; steps: string[] };

export async function onboardDevice(otp: string, userId: string): Promise<OnboardResult> {
  const steps: string[] = [];
  const s = await getZatcaSettings();
  const seller = await sellerParty(s);
  if (seller.missing.length) return { ok: false, message: `أكمل بيانات المنشأة أولاً: ${seller.missing.join("، ")}`, steps };
  if (!/^\d{6}$/.test(otp)) return { ok: false, message: "رمز التحقق (OTP) ستة أرقام من بوابة «فاتورة»", steps };

  const egsId = randomUUID();
  const privateKey = newKeyPair();
  const serial = `1-NGT|2-1.0|3-${egsId}`;
  const commonName = `NGT-EGS-${seller.party.vat}`;
  const csr = buildCsr(privateKey, {
    commonName, serial, orgName: seller.party.name, orgUnit: s.branchName || "الفرع الرئيسي", vat: seller.party.vat!,
    invoiceTypes: "1000", location: `${s.building} ${s.street}، ${s.city}`, industry: s.industry || "خدمات", template: CSR_TEMPLATE[s.env],
  });
  steps.push("أُنشئ زوج المفاتيح وطلب الشهادة");

  let compliance: Csid;
  try {
    compliance = await complianceCsid(s.env, csr, otp);
  } catch (e) {
    return { ok: false, message: httpMessage(e), steps };
  }
  const device = await db.zatcaDevice.create({
    data: {
      env: s.env, status: "COMPLIANCE", serial, commonName, privateKey: seal(privateKey), csr,
      complianceToken: compliance.token, complianceSecret: seal(compliance.secret), complianceRequestId: compliance.requestId, createdById: userId,
    },
  });
  steps.push("صدرت شهادة الامتثال");

  // فحوص الامتثال الإلزامية: فاتورة ضريبية، إشعار دائن، إشعار مدين (مستندات اختبار لا تدخل سلسلة الفواتير)
  const cert = certFromToken(compliance.token);
  const today = riyadhIso(new Date()).slice(0, 10);
  // مشترٍ اختباري بلا رقم ضريبي (لا يجوز أن يطابق رقم البائع) — يُعرَّف بسجل تجاري
  const sampleBuyer: ZParty = { ...seller.party, name: "عميل اختبار الامتثال", vat: undefined, idScheme: "CRN", id: "1010101010" };
  let pih = FIRST_PIH;
  const kinds: [ZKind, string][] = [["INVOICE", "الفاتورة الضريبية"], ["CREDIT_NOTE", "الإشعار الدائن"], ["DEBIT_NOTE", "الإشعار المدين"]];
  for (const [k, [kind, label]] of kinds.entries()) {
    const input: ZInvoiceInput = {
      kind, number: `TEST-${k + 1}`, uuid: randomUUID(), issueDate: today, issueTime: riyadhTime(new Date()), supplyDate: today, icv: k + 1, pih,
      billingRef: kind === "INVOICE" ? undefined : "TEST-1", reason: kind === "INVOICE" ? undefined : "تعديل قيمة الخدمة",
      paymentCode: "30", seller: seller.party, buyer: sampleBuyer, vatRate: 15,
      lines: [{ name: "خدمة اختبار", quantity: 1, unitPrice: 100, lineTotal: 100 }],
    };
    const signed = signInvoice(input, cert, privateKey, signingNow());
    let r: ZResult;
    try {
      r = await complianceCheck(s.env, compliance, signed.xml, signed.hash, input.uuid);
    } catch (e) {
      await db.zatcaDevice.update({ where: { id: device.id }, data: { lastError: httpMessage(e) } });
      return { ok: false, message: httpMessage(e), steps };
    }
    if (r.httpStatus >= 300 || r.errors.length) {
      const m = `فشل فحص ${label}: ${msgList(r) || r.raw.slice(0, 300)}`;
      await db.zatcaDevice.update({ where: { id: device.id }, data: { lastError: m } });
      return { ok: false, message: m, steps };
    }
    steps.push(`نجح فحص ${label}${r.warnings.length ? ` (مع ${r.warnings.length} تحذير)` : ""}`);
    pih = signed.hash;
  }

  let prod: Csid;
  try {
    prod = await productionCsid(s.env, compliance);
  } catch (e) {
    await db.zatcaDevice.update({ where: { id: device.id }, data: { lastError: httpMessage(e) } });
    return { ok: false, message: httpMessage(e), steps };
  }
  const info = readCert(certFromToken(prod.token));
  // الجهاز البديل يكمل عدّاد وسلسلة الجهاز السابق في البيئة نفسها
  const prev = await activeDevice(s.env);
  await db.$transaction(async (tx) => {
    if (prev) await tx.zatcaDevice.update({ where: { id: prev.id }, data: { status: "RETIRED" } });
    await tx.zatcaDevice.update({
      where: { id: device.id },
      data: {
        status: "ACTIVE", productionToken: prod.token, productionSecret: seal(prod.secret), certExpiry: info.notAfter, activatedAt: new Date(), lastError: null,
        icv: prev?.icv ?? 0, lastHash: prev?.lastHash ?? null,
      },
    });
  });
  steps.push("صدرت شهادة الإنتاج وتفعّل الجهاز");
  return { ok: true, message: "تم ربط جهاز الفوترة بمنصة «فاتورة» بنجاح", steps };
}

// ── الاعتماد المسبق (Clearance) ──────────────────────────────────────
export type ClearOutcome =
  | { status: "SKIPPED" }
  | { status: "CLEARED"; warnings: ZMessage[] }
  | { status: "PENDING"; message: string }
  | { status: "REJECTED"; message: string; errors: ZMessage[] };

const PAYMENT_CODE = "30"; // تحويل دائن (السداد يُسجَّل لاحقاً في الدفعات)

async function buildInput(tx: Prisma.TransactionClient, id: string, device: ZatcaDevice): Promise<{ input: ZInvoiceInput } | { error: string }> {
  const inv = await tx.invoice.findUnique({
    where: { id },
    include: { items: { orderBy: { order: "asc" } }, original: { select: { kind: true, number: true } } },
  });
  if (!inv || inv.status !== "ISSUED" || !inv.number || !inv.issuedAt) return { error: "المستند غير صادر" };
  const seller = await sellerParty();
  if (seller.missing.length) return { error: `بيانات المنشأة ناقصة: ${seller.missing.join("، ")}` };
  const buyer = await buyerParty(inv.companyId);
  if (buyer.missing.length) return { error: `بيانات الشركة ناقصة: ${buyer.missing.join("، ")}` };
  const issueDate = dateKey(inv.issueDate ?? inv.issuedAt);
  return {
    input: {
      kind: inv.kind,
      number: invoiceNumber(inv.kind, inv.number),
      uuid: inv.uuid,
      issueDate,
      issueTime: riyadhTime(inv.issuedAt),
      supplyDate: inv.supplyDate ? dateKey(inv.supplyDate) : issueDate,
      icv: device.icv + 1,
      pih: device.lastHash ?? FIRST_PIH,
      billingRef: inv.original ? invoiceNumber(inv.original.kind, inv.original.number) : undefined,
      reason: inv.kind !== "INVOICE" ? inv.reason ?? "تصحيح الفاتورة" : undefined,
      paymentCode: PAYMENT_CODE,
      seller: seller.party,
      buyer: buyer.party,
      vatRate: num(inv.vatRate),
      lines: inv.items.map((it) => ({ name: it.description, quantity: num(it.quantity), unitPrice: num(it.unitPrice), lineTotal: num(it.lineTotal) })),
    },
  };
}

/**
 * يرسل المستند الصادر للاعتماد. يُخصَّص العدّاد والبصمة تحت قفل ويُحفظ المستند «معلّقاً» قبل الإرسال،
 * فإن انقطع الاتصال أُعيد إرسال المستند نفسه لاحقاً (بالبصمة نفسها) دون كسر السلسلة.
 */
export async function submitToZatca(id: string): Promise<ClearOutcome> {
  const s = await getZatcaSettings();
  if (!s.enabled) return { status: "SKIPPED" };

  const prepared = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7240001)`;
      const inv = await tx.invoice.findUnique({ where: { id }, select: { zatcaStatus: true, zatcaXml: true, zatcaHash: true, zatcaDeviceId: true, uuid: true } });
      if (!inv) return { error: "المستند غير موجود" };
      if (inv.zatcaStatus === "CLEARED") return { done: true as const };
      const device = await tx.zatcaDevice.findFirst({ where: { env: s.env, status: "ACTIVE" }, orderBy: { activatedAt: "desc" } });
      if (!device?.productionToken || !device.productionSecret) return { error: "لم يُربط جهاز الفوترة بمنصة «فاتورة»" };
      const csid: Csid = { token: device.productionToken, secret: unseal(device.productionSecret), requestId: "" };
      // إعادة إرسال المعلّق كما هو
      if (inv.zatcaStatus === "PENDING" && inv.zatcaXml && inv.zatcaHash && inv.zatcaDeviceId === device.id) {
        return { csid, xml: inv.zatcaXml, hash: inv.zatcaHash, uuid: inv.uuid };
      }
      const built = await buildInput(tx, id, device);
      if ("error" in built) return built;
      const signed = signInvoice(built.input, certFromToken(device.productionToken), unseal(device.privateKey), signingNow());
      await tx.zatcaDevice.update({ where: { id: device.id }, data: { icv: built.input.icv, lastHash: signed.hash } });
      await tx.invoice.update({
        where: { id },
        data: { zatcaStatus: "PENDING", zatcaIcv: built.input.icv, zatcaHash: signed.hash, zatcaXml: signed.xml, zatcaQr: null, zatcaDeviceId: device.id, zatcaAt: new Date(), zatcaMessages: [] },
      });
      return { csid, xml: signed.xml, hash: signed.hash, uuid: built.input.uuid };
    },
    { timeout: 20_000, maxWait: 30_000 },
  );
  if ("done" in prepared) return { status: "CLEARED", warnings: [] };
  if ("error" in prepared) return { status: "PENDING", message: prepared.error ?? "تعذّر تجهيز المستند" };

  let r: ZResult;
  try {
    r = await clearInvoice(s.env, prepared.csid, prepared.xml, prepared.hash, prepared.uuid);
  } catch (e) {
    const message = httpMessage(e);
    await db.invoice.update({ where: { id }, data: { zatcaMessages: [{ type: "ERROR", message }] } });
    return { status: "PENDING", message };
  }
  const messages = [...r.errors, ...r.warnings] as unknown as Prisma.InputJsonValue;
  if ((r.httpStatus === 200 || r.httpStatus === 202) && r.status === "CLEARED" && r.clearedXml) {
    await db.invoice.update({
      where: { id },
      data: { zatcaStatus: "CLEARED", zatcaXml: r.clearedXml, zatcaQr: qrFromXml(r.clearedXml), zatcaMessages: messages, zatcaAt: new Date() },
    });
    return { status: "CLEARED", warnings: r.warnings };
  }
  if (r.httpStatus === 400 || r.status === "NOT_CLEARED") {
    await db.invoice.update({ where: { id }, data: { zatcaStatus: "REJECTED", zatcaMessages: messages, zatcaAt: new Date() } });
    await afterReject(id);
    return { status: "REJECTED", message: msgList(r) || r.raw.slice(0, 300), errors: r.errors };
  }
  // 401/403/429/5xx وما شابه: يبقى معلّقاً ويُعاد إرساله
  const message = `ردّت الهيئة (${r.httpStatus}) — سيُعاد الإرسال`;
  await db.invoice.update({ where: { id }, data: { zatcaMessages: [{ type: "ERROR", message, raw: r.raw.slice(0, 500) }] } });
  return { status: "PENDING", message };
}

/**
 * بعد الرفض: الفاتورة تعود مسودة للتصحيح (يُحرَّر رقمها وتأخذ معرّفاً جديداً) ما لم تُسجَّل عليها دفعات أو إشعارات،
 * والإشعار (الدائن أو المدين) المرفوض يُحذف ويُعاد احتساب الفاتورة الأصلية. المستند المرفوض يبقى في سلسلة الجهاز (العدّاد والبصمة).
 */
async function afterReject(id: string) {
  await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id }, select: { kind: true, paid: true, credited: true, debited: true, originalId: true } });
    if (!inv) return;
    if (inv.kind !== "INVOICE") {
      await tx.invoice.delete({ where: { id } });
      if (inv.originalId) await recalcInvoice(tx, inv.originalId);
      return;
    }
    if (num(inv.paid) > 0 || num(inv.credited) > 0 || num(inv.debited) > 0) return;
    await tx.invoice.update({
      where: { id },
      data: { status: "DRAFT", number: null, issueDate: null, issuedAt: null, issuedById: null, seller: Prisma.DbNull, buyer: Prisma.DbNull, uuid: randomUUID() },
    });
  });
}

/** إعادة إرسال المعلّقة (من المهمة اليومية أو زر يدوي) */
export async function retryPending(limit = 50) {
  const s = await getZatcaSettings();
  if (!s.enabled) return { tried: 0, cleared: 0, rejected: 0 };
  const rows = await db.invoice.findMany({ where: { zatcaStatus: "PENDING", status: "ISSUED" }, select: { id: true }, orderBy: { zatcaIcv: "asc" }, take: limit });
  let cleared = 0, rejected = 0;
  for (const r of rows) {
    const o = await submitToZatca(r.id);
    if (o.status === "CLEARED") cleared++;
    if (o.status === "REJECTED") rejected++;
  }
  return { tried: rows.length, cleared, rejected };
}

export const ZATCA_STATUS_LABELS = { CLEARED: "معتمدة من «فاتورة»", PENDING: "بانتظار اعتماد «فاتورة»", REJECTED: "رفضتها «فاتورة»" } as const;
export const ZATCA_STATUS_STYLES = {
  CLEARED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;

/** المهمة اليومية: إعادة إرسال المعلّق، وتنبيه الحسابات بما بقي معلّقاً أو مرفوضاً وبقرب انتهاء الشهادة */
export async function zatcaDaily(today: Date, once: (key: string) => Promise<boolean>) {
  const s = await getZatcaSettings();
  if (!s.enabled) return 0;
  const { notify, sectionUsers } = await import("../notifications");
  const r = await retryPending();
  const [pending, rejected, device] = await Promise.all([
    db.invoice.count({ where: { zatcaStatus: "PENDING", status: "ISSUED" } }),
    db.invoice.count({ where: { zatcaStatus: "REJECTED", status: "ISSUED" } }),
    activeDevice(s.env),
  ]);
  const key = dateKey(today);
  let sent = 0;
  if ((pending || rejected) && (await once(`zatca-open:${key}`))) {
    await notify({
      to: await sectionUsers("accounts", "MANAGE"), kind: "ACCOUNTS", href: "/accounts/invoices/zatca",
      title: "مستندات لم تعتمدها «فاتورة»",
      body: [pending && `${pending} بانتظار الاعتماد`, rejected && `${rejected} مرفوض`, r.cleared && `واعتُمد اليوم ${r.cleared} بعد إعادة الإرسال`].filter(Boolean).join("، "),
    });
    sent++;
  }
  const left = device?.certExpiry ? Math.ceil((device.certExpiry.getTime() - today.getTime()) / 86400000) : null;
  if (left !== null && left <= 30 && (await once(`zatca-cert:${device!.id}:${left <= 7 ? "7" : "30"}`))) {
    await notify({
      to: await sectionUsers("accounts", "MANAGE"), kind: "ACCOUNTS", href: "/accounts/invoices/zatca",
      title: "شهادة جهاز الفوترة تقترب من الانتهاء",
      body: `تنتهي خلال ${left} يوماً — أعد ربط الجهاز برمز OTP جديد من بوابة «فاتورة» قبل انتهائها`,
    });
    sent++;
  }
  return sent + r.cleared;
}
