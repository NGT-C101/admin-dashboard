// الألوان: ترتيب ثابت من لوحة فئوية مُتحقَّق منها لعمى الألوان على الخلفية الداكنة
// الأرشيف: تصنيف مستندات العميل وشركاته ومعاملاته وعقوده في مجموعات (بلا قراءة لمحتوى الملفات)
import type { DocType } from "@prisma/client";
import { DOC_TYPE_LABELS } from "@/lib/documents";

export type ArchiveCat = "identity" | "licenses" | "tax" | "contracts" | "outputs" | "receipts" | "other";
export const ARCHIVE_CATS: { key: ArchiveCat; label: string; color: string; types: DocType[] }[] = [
  { key: "identity", label: "الهوية والسجلات", color: "#338ced", types: ["CR", "NATIONAL_ID", "PASSPORT", "NATIONAL_ADDRESS"] },
  { key: "licenses", label: "التراخيص", color: "#e76624", types: ["BALADY_LICENSE", "OTHER_LICENSE"] },
  { key: "tax", label: "الزكاة والضريبة", color: "#00a888", types: ["ZAKAT_CERT", "VAT_CERT"] },
  { key: "contracts", label: "العقود", color: "#d28e05", types: ["CONTRACT", "WORK_CONTRACT"] },
  { key: "outputs", label: "مخرجات المعاملات", color: "#e24d8b", types: ["CERTIFICATE", "LETTER"] },
  { key: "receipts", label: "الإيصالات", color: "#0aac23", types: ["PAYMENT_RECEIPT"] },
  { key: "other", label: "أخرى", color: "#9887ef", types: ["QUALIFICATION", "OTHER"] },
];
export const catOf = (t: DocType): ArchiveCat => ARCHIVE_CATS.find((c) => c.types.includes(t))?.key ?? "other";

export type ArchiveDoc = {
  id: string; type: DocType; title: string | null; fileName: string; mimeType: string; size: number; expiresAt: Date | null; createdAt: Date;
  source: string;
};

export function matches(d: ArchiveDoc, q: string) {
  if (!q) return true;
  const s = q.trim().toLowerCase();
  return [d.title ?? "", d.fileName, DOC_TYPE_LABELS[d.type], d.source].some((x) => x.toLowerCase().includes(s));
}

export function fileSize(n: number) {
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} م.ب` : `${Math.max(1, Math.round(n / 1024))} ك.ب`;
}
