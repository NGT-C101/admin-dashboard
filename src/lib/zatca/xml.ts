// بناء فاتورة UBL 2.1 بمواصفات «فاتورة» (المرحلة الثانية) وختمها: البصمة، التوقيع، الخصائص الموقّعة، رمز QR
// يُكتب المستند بالصيغة القانونية (C14N) مباشرة: ترتيب ثابت للنطاقات، بلا وسوم مغلقة ذاتياً، ترميز موحّد للنصوص،
// فتُحسب البصمة بحذف العناصر الثلاثة المستثناة (التوقيع، الامتدادات، QR) من النص كما هو.
import { createHash, createPrivateKey, sign } from "node:crypto";
import { certInfo, type CertInfo } from "./der";

export const FIRST_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

export type ZKind = "INVOICE" | "CREDIT_NOTE" | "DEBIT_NOTE";
const TYPE_CODE: Record<ZKind, string> = { INVOICE: "388", CREDIT_NOTE: "381", DEBIT_NOTE: "383" };

export type ZAddress = { street: string; building: string; district: string; city: string; postal: string; additional?: string };
export type ZParty = ZAddress & { name: string; vat?: string; idScheme?: string; id?: string };
export type ZLine = { name: string; quantity: number; unitPrice: number; lineTotal: number };
export type ZInvoiceInput = {
  kind: ZKind;
  number: string; // رقم الفاتورة الظاهر (INV-0001)
  uuid: string;
  issueDate: string; // YYYY-MM-DD
  issueTime: string; // HH:mm:ss
  supplyDate: string; // YYYY-MM-DD
  icv: number; // عدّاد الفواتير في الجهاز
  pih: string; // بصمة الفاتورة السابقة
  billingRef?: string; // رقم الفاتورة الأصلية (للإشعارات)
  reason?: string; // سبب الإشعار
  paymentCode: string; // 10 نقد، 30 آجل، 42 تحويل، 48 بطاقة، 1 غير محدد
  seller: ZParty & { crn: string };
  buyer: ZParty;
  vatRate: number; // 15 أو 0
  lines: ZLine[];
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;").replace(/\t/g, "&#x9;").replace(/\n/g, "&#xA;");
export const amt = (n: number) => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2);

type Node = { name: string; attrs?: Record<string, string>; text?: string; kids?: (Node | null | false | undefined)[] };
const n = (name: string, text: string | number, attrs?: Record<string, string>): Node => ({ name, text: String(text), attrs });
const g = (name: string, kids: Node["kids"], attrs?: Record<string, string>): Node => ({ name, kids, attrs });
const money = (name: string, v: number) => n(name, amt(v), { currencyID: "SAR" });

function render(node: Node, depth: number): string {
  const pad = "    ".repeat(depth);
  const attrs = Object.entries(node.attrs ?? {}).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
  if (node.text !== undefined) return `${pad}<${node.name}${attrs}>${esc(node.text)}</${node.name}>`;
  const kids = (node.kids ?? []).filter(Boolean) as Node[];
  return `${pad}<${node.name}${attrs}>\n${kids.map((k) => render(k, depth + 1)).join("\n")}\n${pad}</${node.name}>`;
}

function party(p: ZParty, seller: boolean, crn?: string): Node {
  const ident = seller
    ? g("cac:PartyIdentification", [n("cbc:ID", crn ?? "", { schemeID: "CRN" })])
    : !p.vat && p.id ? g("cac:PartyIdentification", [n("cbc:ID", p.id, { schemeID: p.idScheme ?? "CRN" })]) : null;
  return g("cac:Party", [
    ident,
    g("cac:PostalAddress", [
      n("cbc:StreetName", p.street),
      p.additional ? n("cbc:AdditionalStreetName", p.additional) : null,
      n("cbc:BuildingNumber", p.building),
      n("cbc:CitySubdivisionName", p.district),
      n("cbc:CityName", p.city),
      n("cbc:PostalZone", p.postal),
      g("cac:Country", [n("cbc:IdentificationCode", "SA")]),
    ]),
    g("cac:PartyTaxScheme", [p.vat ? n("cbc:CompanyID", p.vat) : null, g("cac:TaxScheme", [n("cbc:ID", "VAT")])]),
    g("cac:PartyLegalEntity", [n("cbc:RegistrationName", p.name)]),
  ]);
}

function taxCategory(tag: string, rate: number): Node {
  const zero = rate === 0;
  return g(tag, [
    n("cbc:ID", zero ? "O" : "S"),
    n("cbc:Percent", rate.toFixed(2)),
    zero ? n("cbc:TaxExemptionReasonCode", "VATEX-SA-OOS") : null,
    zero ? n("cbc:TaxExemptionReason", "Not subject to VAT") : null,
    g("cac:TaxScheme", [n("cbc:ID", "VAT")]),
  ]);
}

export function totals(i: ZInvoiceInput) {
  const lines = i.lines.map((l) => {
    const net = Math.round(l.lineTotal * 100) / 100;
    const vat = Math.round(net * i.vatRate) / 100;
    return { ...l, net, vat };
  });
  const net = Math.round(lines.reduce((s, l) => s + l.net, 0) * 100) / 100;
  const vat = Math.round(net * i.vatRate) / 100;
  return { lines, net, vat, total: Math.round((net + vat) * 100) / 100 };
}

const NS = 'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"';

/** أجزاء المستند: الرأس، ثم ما قبل QR، ثم QR، ثم التوقيع، ثم الباقي */
function parts(i: ZInvoiceInput) {
  const t = totals(i);
  const head: Node[] = [
    n("cbc:ProfileID", "reporting:1.0"),
    n("cbc:ID", i.number),
    n("cbc:UUID", i.uuid),
    n("cbc:IssueDate", i.issueDate),
    n("cbc:IssueTime", i.issueTime),
    n("cbc:InvoiceTypeCode", TYPE_CODE[i.kind], { name: "0100000" }),
    n("cbc:DocumentCurrencyCode", "SAR"),
    n("cbc:TaxCurrencyCode", "SAR"),
  ];
  if (i.billingRef) head.push(g("cac:BillingReference", [g("cac:InvoiceDocumentReference", [n("cbc:ID", i.billingRef)])]));
  head.push(
    g("cac:AdditionalDocumentReference", [n("cbc:ID", "ICV"), n("cbc:UUID", i.icv)]),
    g("cac:AdditionalDocumentReference", [n("cbc:ID", "PIH"), g("cac:Attachment", [n("cbc:EmbeddedDocumentBinaryObject", i.pih, { mimeCode: "text/plain" })])]),
  );
  const signature = g("cac:Signature", [
    n("cbc:ID", "urn:oasis:names:specification:ubl:signature:Invoice"),
    n("cbc:SignatureMethod", "urn:oasis:names:specification:ubl:dsig:enveloped:xades"),
  ]);
  const tail: Node[] = [
    g("cac:AccountingSupplierParty", [party(i.seller, true, i.seller.crn)]),
    g("cac:AccountingCustomerParty", [party(i.buyer, false)]),
    g("cac:Delivery", [n("cbc:ActualDeliveryDate", i.supplyDate)]),
    g("cac:PaymentMeans", [n("cbc:PaymentMeansCode", i.paymentCode), i.reason ? n("cbc:InstructionNote", i.reason) : null]),
    g("cac:TaxTotal", [
      money("cbc:TaxAmount", t.vat),
      g("cac:TaxSubtotal", [money("cbc:TaxableAmount", t.net), money("cbc:TaxAmount", t.vat), taxCategory("cac:TaxCategory", i.vatRate)]),
    ]),
    g("cac:TaxTotal", [money("cbc:TaxAmount", t.vat)]),
    g("cac:LegalMonetaryTotal", [
      money("cbc:LineExtensionAmount", t.net),
      money("cbc:TaxExclusiveAmount", t.net),
      money("cbc:TaxInclusiveAmount", t.total),
      money("cbc:AllowanceTotalAmount", 0),
      money("cbc:PrepaidAmount", 0),
      money("cbc:PayableAmount", t.total),
    ]),
    ...t.lines.map((l, k) =>
      g("cac:InvoiceLine", [
        n("cbc:ID", k + 1),
        n("cbc:InvoicedQuantity", String(l.quantity), { unitCode: "PCE" }),
        money("cbc:LineExtensionAmount", l.net),
        g("cac:TaxTotal", [money("cbc:TaxAmount", l.vat), money("cbc:RoundingAmount", l.net + l.vat)]),
        g("cac:Item", [n("cbc:Name", l.name), taxCategory("cac:ClassifiedTaxCategory", i.vatRate)]),
        g("cac:Price", [money("cbc:PriceAmount", l.quantity ? l.net / l.quantity : l.unitPrice)]),
      ]),
    ),
  ];
  const r = (nodes: Node[]) => nodes.map((x) => "\n" + render(x, 1)).join("");
  return { t, head: r(head), signature: r([signature]), tail: r(tail) };
}

const qrRef = (qr: string) =>
  "\n" + render(g("cac:AdditionalDocumentReference", [n("cbc:ID", "QR"), g("cac:Attachment", [n("cbc:EmbeddedDocumentBinaryObject", qr, { mimeCode: "text/plain" })])]), 1);

/** البصمة = SHA-256 للمستند القانوني بعد حذف الامتدادات والتوقيع وQR (base64) */
export function invoiceHash(i: ZInvoiceInput): string {
  const p = parts(i);
  // حذف عنصري QR والتوقيع يُبقي المسافات التي تسبقهما (عُقد النص المجاورة لا تُحذف)
  const canonical = `<Invoice ${NS}>${p.head}\n    \n    ${p.tail}\n</Invoice>`;
  return createHash("sha256").update(canonical, "utf8").digest("base64");
}

function tlvQr(tags: (string | Buffer)[]): string {
  const out: Buffer[] = [];
  tags.forEach((v, k) => {
    const b = Buffer.isBuffer(v) ? v : Buffer.from(v, "utf8");
    out.push(Buffer.from([k + 1, b.length]), b);
  });
  return Buffer.concat(out).toString("base64");
}

const certHash = (body: string) => Buffer.from(createHash("sha256").update(body).digest("hex")).toString("base64");
export const readCert = (body: string): CertInfo => certInfo(body, certHash);

function signedProperties(time: string, c: CertInfo, forSigning: boolean, base: number): string {
  const p = (k: number) => " ".repeat(base + 4 * k);
  const ds = forSigning ? ' xmlns:ds="http://www.w3.org/2000/09/xmldsig#"' : "";
  const digestMethod = forSigning
    ? `<ds:DigestMethod${ds} Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>`
    : `<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>`;
  return [
    `<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">`,
    `${p(1)}<xades:SignedSignatureProperties>`,
    `${p(2)}<xades:SigningTime>${time}</xades:SigningTime>`,
    `${p(2)}<xades:SigningCertificate>`,
    `${p(3)}<xades:Cert>`,
    `${p(4)}<xades:CertDigest>`,
    `${p(5)}${digestMethod}`,
    `${p(5)}<ds:DigestValue${ds}>${c.hash}</ds:DigestValue>`,
    `${p(4)}</xades:CertDigest>`,
    `${p(4)}<xades:IssuerSerial>`,
    `${p(5)}<ds:X509IssuerName${ds}>${esc(c.issuer)}</ds:X509IssuerName>`,
    `${p(5)}<ds:X509SerialNumber${ds}>${c.serial}</ds:X509SerialNumber>`,
    `${p(4)}</xades:IssuerSerial>`,
    `${p(3)}</xades:Cert>`,
    `${p(2)}</xades:SigningCertificate>`,
    `${p(1)}</xades:SignedSignatureProperties>`,
    `${p(0)}</xades:SignedProperties>`,
  ].join("\n");
}

function extension(hash: string, spHash: string, sig: string, cert: string, sp: string): string {
  const L = (d: number, s: string) => "    ".repeat(d) + s;
  return [
    "",
    L(2, "<ext:UBLExtension>"),
    L(3, "<ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI>"),
    L(3, "<ext:ExtensionContent>"),
    L(4, '<sig:UBLDocumentSignatures xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2" xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2">'),
    L(5, "<sac:SignatureInformation>"),
    L(6, "<cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID>"),
    L(6, "<sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>"),
    L(6, '<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature">'),
    L(7, "<ds:SignedInfo>"),
    L(8, '<ds:CanonicalizationMethod Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:CanonicalizationMethod>'),
    L(8, '<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod>'),
    L(8, '<ds:Reference Id="invoiceSignedData" URI="">'),
    L(9, "<ds:Transforms>"),
    L(10, '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">'),
    L(11, "<ds:XPath>not(//ancestor-or-self::ext:UBLExtensions)</ds:XPath>"),
    L(10, "</ds:Transform>"),
    L(10, '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">'),
    L(11, "<ds:XPath>not(//ancestor-or-self::cac:Signature)</ds:XPath>"),
    L(10, "</ds:Transform>"),
    L(10, '<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">'),
    L(11, "<ds:XPath>not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])</ds:XPath>"),
    L(10, "</ds:Transform>"),
    L(10, '<ds:Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:Transform>'),
    L(9, "</ds:Transforms>"),
    L(9, '<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>'),
    L(9, `<ds:DigestValue>${hash}</ds:DigestValue>`),
    L(8, "</ds:Reference>"),
    L(8, '<ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties">'),
    L(9, '<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>'),
    L(9, `<ds:DigestValue>${spHash}</ds:DigestValue>`),
    L(8, "</ds:Reference>"),
    L(7, "</ds:SignedInfo>"),
    L(7, `<ds:SignatureValue>${sig}</ds:SignatureValue>`),
    L(7, "<ds:KeyInfo>"),
    L(8, "<ds:X509Data>"),
    L(9, `<ds:X509Certificate>${cert}</ds:X509Certificate>`),
    L(8, "</ds:X509Data>"),
    L(7, "</ds:KeyInfo>"),
    L(7, "<ds:Object>"),
    // محتوى ds:Object مُزاح أربع مسافات كما يتوقعه المدقق عند حساب بصمة الخصائص الموقّعة
    L(7, '<xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">'),
    L(8, sp),
    L(7, "</xades:QualifyingProperties>"),
    L(7, "</ds:Object>"),
    L(6, "</ds:Signature>"),
    L(5, "</sac:SignatureInformation>"),
    L(4, "</sig:UBLDocumentSignatures>"),
    L(3, "</ext:ExtensionContent>"),
    L(2, "</ext:UBLExtension>"),
    L(1, ""),
  ].join("\n");
}

export type Signed = { xml: string; hash: string; qr: string; totals: ReturnType<typeof totals> };

/** يختم الفاتورة بشهادة الجهاز ومفتاحه — signingTime بصيغة YYYY-MM-DDTHH:mm:ss */
export function signInvoice(i: ZInvoiceInput, certBody: string, privateKeyPem: string, signingTime: string): Signed {
  const p = parts(i);
  const hash = invoiceHash(i);
  const c = readCert(certBody);
  const signature = sign("sha256", Buffer.from(hash, "base64"), createPrivateKey(privateKeyPem)).toString("base64");
  const qr = tlvQr([
    i.seller.name,
    i.seller.vat ?? "",
    `${i.issueDate}T${i.issueTime}`,
    amt(p.t.total),
    amt(p.t.vat),
    hash,
    Buffer.from(signature),
    c.publicKey,
    c.signature,
  ]);
  const spHash = Buffer.from(createHash("sha256").update(signedProperties(signingTime, c, true, 32)).digest("hex")).toString("base64");
  const ext = extension(hash, spHash, signature, c.body, signedProperties(signingTime, c, false, 32));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice ${NS}><ext:UBLExtensions>${ext}</ext:UBLExtensions>${p.head}${qrRef(qr)}${p.signature}${p.tail}\n</Invoice>`;
  return { xml, hash, qr, totals: p.t };
}

/** يستخرج رمز QR من مستند (مثل الفاتورة المعتمدة العائدة من الهيئة) */
export function qrFromXml(xml: string): string | null {
  const m = xml.match(/<cbc:ID>QR<\/cbc:ID>\s*<cac:Attachment>\s*<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)</);
  return m ? m[1].trim() : null;
}
