// اعتماد العروض وتوقيع العقود من بوابة العميل: التحقق من صورة التوقيع، وبصمة نص المستند وقت القرار
import { createHash } from "node:crypto";

export const SIGNATURE_MAX_BYTES = 150_000; // صورة التوقيع بعد فك الترميز
const PNG_PREFIX = "data:image/png;base64,";
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// صورة توقيع مرسومة صالحة: PNG فقط، بحجم معقول وليست فارغة
export function validSignatureImage(v: unknown): string | null {
  if (typeof v !== "string" || !v.startsWith(PNG_PREFIX)) return null;
  const b64 = v.slice(PNG_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  const buf = Buffer.from(b64, "base64");
  if (buf.length < 200 || buf.length > SIGNATURE_MAX_BYTES || !buf.subarray(0, 8).equals(PNG_MAGIC)) return null;
  return PNG_PREFIX + buf.toString("base64");
}

const sha = (o: unknown) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const num = (v: { toString(): string } | null | undefined) => (v == null ? null : Number(v.toString()).toFixed(2));

type QuoteLike = {
  number: number; title: string; validUntil: Date; subtotal: { toString(): string }; vatAmount: { toString(): string }; total: { toString(): string };
  govFees: { toString(): string } | null; paymentTerms: string | null; notes: string | null;
  items: { description: string; quantity: number | { toString(): string }; unitPrice: { toString(): string } }[];
};
export function quoteHash(q: QuoteLike) {
  return sha({
    n: q.number, t: q.title, v: day(q.validUntil), s: num(q.subtotal), vat: num(q.vatAmount), tot: num(q.total), g: num(q.govFees),
    p: q.paymentTerms ?? null, notes: q.notes ?? null, items: q.items.map((i) => [i.description, String(i.quantity), num(i.unitPrice)]),
  });
}

type ContractLike = {
  number: number; title: string; value: { toString(): string } | null; startDate: Date; endDate: Date | null; terms: string | null;
  content: unknown; vars: unknown;
};
export function contractHash(c: ContractLike) {
  return sha({ n: c.number, t: c.title, v: num(c.value), s: day(c.startDate), e: day(c.endDate), terms: c.terms ?? null, content: c.content ?? null, vars: c.vars ?? null });
}

export const shortHash = (h: string) => h.slice(0, 12).toUpperCase();
