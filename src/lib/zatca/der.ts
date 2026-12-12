// ترميز DER مبسّط — يكفي لبناء طلب شهادة (CSR) بمواصفات «فاتورة» وقراءة الشهادة الصادرة
// (Node لا يُنشئ CSR، والمنحنى المطلوب secp256k1 مدعوم في crypto لتوليد المفاتيح والتوقيع)
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, X509Certificate } from "node:crypto";

function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
export const tlv = (tag: number, body: Buffer) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
export const seq = (...items: Buffer[]) => tlv(0x30, Buffer.concat(items));
export const set = (...items: Buffer[]) => tlv(0x31, Buffer.concat(items));
export const utf8 = (s: string) => tlv(0x0c, Buffer.from(s, "utf8"));
export const printable = (s: string) => tlv(0x13, Buffer.from(s, "ascii"));
export const octet = (b: Buffer) => tlv(0x04, b);
export const int = (n: number) => tlv(0x02, Buffer.from([n]));

export function oid(dotted: string): Buffer {
  const parts = dotted.split(".").map(Number);
  const out: number[] = [parts[0] * 40 + parts[1]];
  for (const p of parts.slice(2)) {
    const chunk: number[] = [p & 0x7f];
    for (let v = Math.floor(p / 128); v > 0; v = Math.floor(v / 128)) chunk.unshift(0x80 | (v & 0x7f));
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

const OID = {
  CN: "2.5.4.3", C: "2.5.4.6", O: "2.5.4.10", OU: "2.5.4.11",
  SN: "2.5.4.4", UID: "0.9.2342.19200300.100.1.1", title: "2.5.4.12", registeredAddress: "2.5.4.26", businessCategory: "2.5.4.15",
  extensionRequest: "1.2.840.113549.1.9.14", templateName: "1.3.6.1.4.1.311.20.2", subjectAltName: "2.5.29.17",
  ecdsaSha256: "1.2.840.10045.4.3.2",
};

const rdn = (type: string, value: Buffer) => set(seq(oid(type), value));

export type CsrInput = {
  commonName: string; // معرّف الجهاز (حر)
  orgUnit: string; // اسم الفرع
  orgName: string; // اسم المكلّف
  serial: string; // 1-الحل|2-الطراز|3-المعرف
  vat: string; // الرقم الضريبي
  invoiceTypes: string; // «1000» = فواتير ضريبية قياسية فقط
  location: string; // عنوان الفرع
  industry: string; // النشاط
  template: string; // TSTZATCA-Code-Signing / PREZATCA-Code-Signing / ZATCA-Code-Signing
};

/** يولّد زوج مفاتيح secp256k1 — المفتاح الخاص بصيغة PEM (SEC1) */
export function newKeyPair(): string {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  return privateKey.export({ type: "sec1", format: "pem" }).toString();
}

/** طلب شهادة موقّع بالمفتاح الخاص — يُعاد بصيغة PEM */
export function buildCsr(privateKeyPem: string, i: CsrInput): string {
  const key = createPrivateKey(privateKeyPem);
  const spki = createPublicKey(key).export({ type: "spki", format: "der" });
  const subject = seq(
    rdn(OID.C, printable("SA")),
    rdn(OID.OU, utf8(i.orgUnit)),
    rdn(OID.O, utf8(i.orgName)),
    rdn(OID.CN, utf8(i.commonName)),
  );
  const dirName = seq(
    rdn(OID.SN, utf8(i.serial)),
    rdn(OID.UID, utf8(i.vat)),
    rdn(OID.title, utf8(i.invoiceTypes)),
    rdn(OID.registeredAddress, utf8(i.location)),
    rdn(OID.businessCategory, utf8(i.industry)),
  );
  const extensions = seq(
    seq(oid(OID.templateName), octet(utf8(i.template))),
    seq(oid(OID.subjectAltName), octet(seq(tlv(0xa4, dirName)))),
  );
  const attributes = tlv(0xa0, seq(oid(OID.extensionRequest), set(extensions)));
  const info = seq(int(0), subject, spki, attributes);
  const signature = sign("sha256", info, key); // ECDSA بصيغة DER
  const der = seq(info, seq(oid(OID.ecdsaSha256)), tlv(0x03, Buffer.concat([Buffer.from([0]), signature])));
  const b64 = der.toString("base64").replace(/(.{64})/g, "$1\n").trim();
  return `-----BEGIN CERTIFICATE REQUEST-----\n${b64}\n-----END CERTIFICATE REQUEST-----\n`;
}

// قراءة DER: يعيد عناصر التسلسل الأعلى مع موضعها
function readTlv(buf: Buffer, pos: number) {
  const tag = buf[pos];
  let l = buf[pos + 1], hdr = 2;
  if (l & 0x80) {
    const n = l & 0x7f;
    l = 0;
    for (let k = 0; k < n; k++) l = l * 256 + buf[pos + 2 + k];
    hdr = 2 + n;
  }
  return { tag, start: pos + hdr, end: pos + hdr + l };
}
function children(buf: Buffer, start: number, end: number) {
  const out: ReturnType<typeof readTlv>[] = [];
  for (let p = start; p < end; ) {
    const t = readTlv(buf, p);
    out.push(t);
    p = t.end;
  }
  return out;
}

export type CertInfo = {
  body: string; // الشهادة base64 بلا ترويسة
  hash: string; // base64(hex(sha256(body)))
  issuer: string; // بصيغة «CN=..., DC=...»
  serial: string; // عشري
  publicKey: Buffer; // SubjectPublicKeyInfo DER (الوسم 8)
  signature: Buffer; // توقيع الجهة المُصدِرة على الشهادة (الوسم 9)
  notAfter: Date;
};

/** يقرأ شهادة «فاتورة» — body هو base64 للشهادة (وليس PEM) */
export function certInfo(body: string, hashFn: (s: string) => string): CertInfo {
  const clean = body.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Buffer.from(clean, "base64");
  const x = new X509Certificate(der);
  const top = readTlv(der, 0);
  const [, , sigBits] = children(der, top.start, top.end);
  return {
    body: clean,
    hash: hashFn(clean),
    issuer: x.issuer.split("\n").reverse().join(", "),
    serial: BigInt(`0x${x.serialNumber}`).toString(10),
    publicKey: x.publicKey.export({ type: "spki", format: "der" }),
    signature: der.subarray(sigBits.start + 1, sigBits.end),
    notAfter: new Date(x.validTo),
  };
}
