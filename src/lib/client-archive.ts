// الأرشيف: تصنيف مستندات العميل وشركاته ومعاملاته وعقوده في مجموعات (بلا قراءة لمحتوى الملفات)
import type { DocType } from "@prisma/client";
import { DOC_TYPE_LABELS } from "@/lib/documents";

export type ArchiveCat = "identity" | "licenses" | "tax" | "contracts" | "outputs" | "receipts" | "other";
export const ARCHIVE_CATS: { key: ArchiveCat; label: string; color: string; types: DocType[] }[] = [
  { key: "identity", label: "الهوية والسجلات", color: "#c9a45c", types: ["CR", "NATIONAL_ID", "PASSPORT", "NATIONAL_ADDRESS"] },
  { key: "licenses", label: "التراخيص", color: "#2dd4bf", types: ["BALADY_LICENSE", "OTHER_LICENSE"] },
  { key: "tax", label: "الزكاة والضريبة", color: "#60a5fa", types: ["ZAKAT_CERT", "VAT_CERT"] },
  { key: "contracts", label: "العقود", color: "#a78bfa", types: ["CONTRACT", "WORK_CONTRACT"] },
  { key: "outputs", label: "مخرجات المعاملات", color: "#34d399", types: ["CERTIFICATE", "LETTER"] },
  { key: "receipts", label: "الإيصالات", color: "#fb923c", types: ["PAYMENT_RECEIPT"] },
  { key: "other", label: "أخرى", color: "#94a3b8", types: ["QUALIFICATION", "OTHER"] },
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
