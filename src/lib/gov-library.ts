// مكتبة الإجراءات الحكومية: أدوات مشتركة
import type { PrismaClient } from "@prisma/client";
import { DAY_MS } from "@/lib/time";

export const RECENT_CHANGE_DAYS = 30; // تغيير الجهة يظل ظاهراً كتنبيه على المعاملات الجارية لهذه المدة
export const GUIDE_MAX = 5000;
export const recentChangeSince = (now = new Date()) => new Date(now.getTime() - RECENT_CHANGE_DAYS * DAY_MS);

// رابط الجهة: https فقط (لا روابط javascript أو http)
export function safeOfficialUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && v.length <= 500 ? u.toString() : null;
  } catch {
    return null;
  }
}

// الأتعاب والرسوم المعتادة للخدمة: تُستخدم فقط إن تُركت فارغة في نموذج المعاملة
export async function serviceFeeDefaults(
  db: PrismaClient,
  serviceTypeId: string | null | undefined,
  given: { fee?: unknown; govFees?: unknown },
) {
  if (!serviceTypeId || (given.fee != null && given.govFees != null)) return {};
  const s = await db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { stdFee: true, stdGovFees: true } });
  if (!s) return {};
  return {
    ...(given.fee == null && s.stdFee != null ? { fee: s.stdFee } : {}),
    ...(given.govFees == null && s.stdGovFees != null ? { govFees: s.stdGovFees } : {}),
  };
}
