import "server-only";
// فحص الملفات: سجلات في قاعدة البيانات ملفها غير موجود على السيرفر (حُذف يدوياً أو لم يُسترجع من نسخة احتياطية)
import { db } from "./db";
import { storedFileExists } from "./storage";

export type MissingFile = { kind: string; label: string; href: string | null };

const KINDS: Record<string, string> = {
  document: "مستند", announcement: "مرفق إعلان", certificate: "شهادة موظف", pr: "ملف علاقات عامة",
  clientLogo: "شعار عميل", companyLogo: "شعار شركة", photo: "صورة موظف", signature: "توقيع مستخدم",
};
export const fileKindLabel = (k: string) => KINDS[k] ?? k;

const docHref = (d: { clientId: string | null; companyId: string | null; employeeId: string | null; transactionId: string | null }) =>
  d.transactionId ? `/requests/all/${d.transactionId}?tab=docs`
  : d.clientId ? `/clients/directory/${d.clientId}?tab=documents`
  : d.companyId ? `/clients/companies/${d.companyId}`
  : d.employeeId ? `/employees/${d.employeeId}` : null;

// يفحص بالدفعات (السقف 20 ألف سجل لكل نوع)
export async function findMissingFiles(): Promise<{ checked: number; missing: MissingFile[] }> {
  const [docs, ann, certs, pr, clients, companies, emps, users] = await Promise.all([
    db.document.findMany({ select: { storageKey: true, fileName: true, clientId: true, companyId: true, employeeId: true, transactionId: true }, take: 20000 }),
    db.announcementFile.findMany({ select: { storageKey: true, fileName: true, announcementId: true }, take: 20000 }),
    db.employeeCertificate.findMany({ where: { storageKey: { not: null } }, select: { storageKey: true, fileName: true, employeeId: true }, take: 20000 }),
    db.prFile.findMany({ select: { storageKey: true, fileName: true }, take: 20000 }),
    db.client.findMany({ where: { logoKey: { not: null } }, select: { id: true, logoKey: true } }),
    db.company.findMany({ where: { logoKey: { not: null } }, select: { id: true, logoKey: true } }),
    db.employee.findMany({ where: { photoKey: { not: null } }, select: { id: true, photoKey: true } }),
    db.user.findMany({ where: { signatureKey: { not: null } }, select: { id: true, signatureKey: true } }),
  ]);
  const items: { key: string; m: MissingFile }[] = [
    ...docs.map((d) => ({ key: d.storageKey, m: { kind: "document", label: d.fileName, href: docHref(d) } })),
    ...ann.map((a) => ({ key: a.storageKey, m: { kind: "announcement", label: a.fileName, href: `/announcements/${a.announcementId}` } })),
    ...certs.map((c) => ({ key: c.storageKey!, m: { kind: "certificate", label: c.fileName ?? "شهادة", href: `/employees/${c.employeeId}` } })),
    ...pr.map((p) => ({ key: p.storageKey, m: { kind: "pr", label: p.fileName, href: null } })),
    ...clients.map((c) => ({ key: c.logoKey!, m: { kind: "clientLogo", label: "شعار العميل", href: `/clients/directory/${c.id}` } })),
    ...companies.map((c) => ({ key: c.logoKey!, m: { kind: "companyLogo", label: "شعار الشركة", href: `/clients/companies/${c.id}` } })),
    ...emps.map((e) => ({ key: e.photoKey!, m: { kind: "photo", label: "صورة الموظف", href: `/employees/${e.id}` } })),
    // التوقيع: صاحب الصفحة فقط يراه، فلا رابط له هنا
    ...users.map((u) => ({ key: u.signatureKey!, m: { kind: "signature", label: "صورة توقيع", href: null } })),
  ];
  const missing: MissingFile[] = [];
  for (let i = 0; i < items.length; i += 200) {
    const part = items.slice(i, i + 200);
    const ok = await Promise.all(part.map((x) => storedFileExists(x.key)));
    part.forEach((x, j) => { if (!ok[j]) missing.push(x.m); });
  }
  return { checked: items.length, missing };
}
