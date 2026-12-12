// واجهة «فاتورة» (هيئة الزكاة والضريبة والجمارك) — الإصدار V2
export type ZatcaEnv = "sandbox" | "simulation" | "production";

export const ZATCA_BASE: Record<ZatcaEnv, string> = {
  sandbox: "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal",
  simulation: "https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation",
  production: "https://gw-fatoora.zatca.gov.sa/e-invoicing/core",
};
export const CSR_TEMPLATE: Record<ZatcaEnv, string> = {
  sandbox: "TSTZATCA-Code-Signing",
  simulation: "PREZATCA-Code-Signing",
  production: "ZATCA-Code-Signing",
};

export type Csid = { token: string; secret: string; requestId: string };
export type ZMessage = { type?: string; code?: string; category?: string; message?: string; status?: string };
export type ZResult = {
  httpStatus: number;
  status: string; // CLEARED / NOT_CLEARED / PASS / ERROR ...
  clearedXml?: string;
  warnings: ZMessage[];
  errors: ZMessage[];
  raw: string;
};

export class ZatcaHttpError extends Error {
  constructor(public httpStatus: number, public body: string) {
    super(`ZATCA ${httpStatus}`);
  }
}

const basic = (c: { token: string; secret: string }) => "Basic " + Buffer.from(`${c.token}:${c.secret}`).toString("base64");

async function post(env: ZatcaEnv, path: string, body: unknown, headers: Record<string, string>) {
  const res = await fetch(ZATCA_BASE[env] + path, {
    method: "POST",
    headers: { "Accept-Version": "V2", "Accept-Language": "ar", "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  return { status: res.status, text: await res.text() };
}

function parseCsid(status: number, text: string): Csid {
  if (status !== 200) throw new ZatcaHttpError(status, text);
  const j = JSON.parse(text);
  if (!j.binarySecurityToken) throw new ZatcaHttpError(status, text);
  return { token: j.binarySecurityToken, secret: j.secret, requestId: String(j.requestID) };
}

/** الشهادة (base64 للـ DER) من رمز الأمان العائد من الهيئة */
export const certFromToken = (token: string) => Buffer.from(token, "base64").toString("utf8");

export async function complianceCsid(env: ZatcaEnv, csrPem: string, otp: string): Promise<Csid> {
  const r = await post(env, "/compliance", { csr: Buffer.from(csrPem).toString("base64") }, { OTP: otp });
  return parseCsid(r.status, r.text);
}

export async function productionCsid(env: ZatcaEnv, compliance: Csid): Promise<Csid> {
  const r = await post(env, "/production/csids", { compliance_request_id: compliance.requestId }, { Authorization: basic(compliance) });
  return parseCsid(r.status, r.text);
}

function parseResult(status: number, text: string): ZResult {
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(text); } catch { /* نص غير JSON */ }
  const v = (j.validationResults ?? {}) as { warningMessages?: ZMessage[]; errorMessages?: ZMessage[]; status?: string };
  const st = String(j.clearanceStatus ?? j.reportingStatus ?? v.status ?? (status >= 500 ? "SERVER_ERROR" : "ERROR"));
  const cleared = typeof j.clearedInvoice === "string" ? Buffer.from(j.clearedInvoice, "base64").toString("utf8") : undefined;
  return { httpStatus: status, status: st, clearedXml: cleared, warnings: v.warningMessages ?? [], errors: v.errorMessages ?? [], raw: text.slice(0, 4000) };
}

const payload = (xml: string, hash: string, uuid: string) => ({ invoiceHash: hash, uuid, invoice: Buffer.from(xml, "utf8").toString("base64") });

export async function complianceCheck(env: ZatcaEnv, c: Csid, xml: string, hash: string, uuid: string): Promise<ZResult> {
  const r = await post(env, "/compliance/invoices", payload(xml, hash, uuid), { Authorization: basic(c) });
  return parseResult(r.status, r.text);
}

export async function clearInvoice(env: ZatcaEnv, c: Csid, xml: string, hash: string, uuid: string): Promise<ZResult> {
  const r = await post(env, "/invoices/clearance/single", payload(xml, hash, uuid), { Authorization: basic(c), "Clearance-Status": "1" });
  return parseResult(r.status, r.text);
}
