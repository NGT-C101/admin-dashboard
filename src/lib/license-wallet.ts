// محفظة التراخيص: بنود الالتزامات النظامية للشركة (والسجل التجاري) بشكل بطاقات، مع الوثيقة المرفوعة المطابقة إن وُجدت
import type { CompanyCompliance, DocType } from "@prisma/client";
import { type ItemState, companyItems } from "@/lib/compliance";
import { type GovKey, licenseGov } from "@/lib/gov-logos";

const DOC_FOR: Record<string, DocType[]> = {
  CR: ["CR"], MUNICIPAL: ["BALADY_LICENSE"], ZAKAT: ["ZAKAT_CERT"], VAT: ["VAT_CERT"], NATIONAL_ADDRESS: ["NATIONAL_ADDRESS"],
};

export type WalletDoc = { id: string; type: DocType; title: string | null; fileName: string; mimeType: string; createdAt: Date };
export type WalletCard = {
  key: string; title: string; gov: GovKey | null; number: string | null; issueDate: Date | null; expiryDate: Date | null;
  state: ItemState; daysLeft: number | null; doc: WalletDoc | null; recordId: string | null; services: string[];
};

export function licenseWallet(
  company: { crExpiry: Date | null; crNumber: string | null },
  records: CompanyCompliance[],
  docs: WalletDoc[],
  today: Date,
) {
  const items = companyItems(company, records, today);
  const newest = [...docs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const cards: WalletCard[] = items.map((it) => {
    const types = DOC_FOR[it.key];
    const words = it.title.replace(/^(رخصة|ترخيص|شهادة|اشتراك)\s+/, "").split(/\s+/).filter((w) => w.length > 2);
    const doc = (types ? newest.find((d) => types.includes(d.type)) : undefined)
      ?? newest.find((d) => ["OTHER_LICENSE", "CERTIFICATE"].includes(d.type) && !!d.title && words.some((w) => d.title!.includes(w)))
      ?? null;
    const exp = it.view?.expiryDate ?? null;
    return {
      key: it.key, title: it.title, gov: licenseGov(it.key, it.title), number: it.view?.number ?? null,
      issueDate: it.view?.issueDate ?? null, expiryDate: exp, state: it.state,
      daysLeft: exp ? Math.round((exp.getTime() - today.getTime()) / 86400000) : null, doc, recordId: it.record?.id ?? null, services: it.services ?? [],
    };
  });
  const active = cards.filter((c) => c.state !== "na" && c.state !== "missing");
  const withDays = active.filter((c) => c.daysLeft != null && c.daysLeft >= 0);
  return {
    cards: active,
    missing: cards.filter((c) => c.state === "missing"),
    valid: active.filter((c) => c.state === "ok").length,
    soon: active.filter((c) => c.state === "soon").length,
    expired: active.filter((c) => c.state === "expired").length,
    avgDays: withDays.length ? Math.round(withDays.reduce((s, c) => s + c.daysLeft!, 0) / withDays.length) : null,
  };
}

// ===== بوابة العميل: الوثائق المرفوعة من العميل وبانتظار مراجعة فريقنا =====
export const CLIENT_UPLOAD_PREFIX = "مرفوع من العميل";
export const WALLET_DOC_TYPES: DocType[] = ["CR", "BALADY_LICENSE", "ZAKAT_CERT", "VAT_CERT", "NATIONAL_ADDRESS", "OTHER_LICENSE", "CERTIFICATE", "OTHER"];
const REVIEW_WINDOW_DAYS = 30;

/** نوع الوثيقة المناسب لرفع نسخة مجدّدة من بطاقة الترخيص */
export const uploadTypeFor = (key: string): DocType => DOC_FOR[key]?.[0] ?? "OTHER_LICENSE";

/**
 * يفصل وثائق العميل غير المراجَعة: مرفوعة من العميل خلال 30 يوماً ولم يُحدَّث بند الترخيص المقابل بعدها.
 * المعلّقة لا تُعرض كنسخة معتمدة للترخيص، وتُعلَّم بطاقتها «استلمنا الوثيقة — قيد المراجعة».
 */
export function splitClientUploads(
  company: { updatedAt: Date },
  records: CompanyCompliance[],
  docs: WalletDoc[],
  today: Date,
) {
  const since = today.getTime() - REVIEW_WINDOW_DAYS * 86400000;
  const reviewedAfter = (d: WalletDoc) => {
    const at = d.createdAt.getTime();
    if (d.type === "CR") return company.updatedAt.getTime() > at + 1000;
    const kinds = Object.entries(DOC_FOR).filter(([, ts]) => ts.includes(d.type)).map(([k]) => k);
    const rel = kinds.length ? records.filter((r) => kinds.includes(r.kind)) : records;
    return rel.some((r) => r.updatedAt.getTime() > at);
  };
  const pending = docs.filter((d) => !!d.title?.startsWith(CLIENT_UPLOAD_PREFIX) && d.createdAt.getTime() >= since && !reviewedAfter(d));
  const ids = new Set(pending.map((d) => d.id));
  return { verified: docs.filter((d) => !ids.has(d.id)), pending };
}

/** بطاقة لديها وثيقة مرفوعة من العميل بانتظار المراجعة (حسب نوع الوثيقة) */
export const pendingFor = (key: string, pending: WalletDoc[]) => pending.find((d) => d.type === uploadTypeFor(key)) ?? null;
