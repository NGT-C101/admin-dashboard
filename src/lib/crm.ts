// هوية العملاء والشركات: الرموز، الشعارات، المربعات اللونية، ومؤشر صحة العميل
import { DAY_MS } from "./time";

export const clientCode = (n: number) => `CL-${String(n).padStart(4, "0")}`;
export const companyCode = (n: number) => `CO-${String(n).padStart(4, "0")}`;

export function logoUrl(kind: "client" | "company", e: { id: string; logoKey?: string | null; logoUpdatedAt?: Date | null }) {
  return e.logoKey ? `/api/logos/${kind}/${e.id}?v=${e.logoUpdatedAt?.getTime() ?? 0}` : null;
}

// تدرجات عميقة متناسقة مع هوية NGT (كحلي وذهبي أساساً، مع درجات داكنة هادئة من الأخضر والعنابي والنحاسي)
export const TILES = [
  "from-[var(--id-navy-900)] to-[var(--id-navy-600)]", // كحلي
  "from-[var(--id-navy-800)] to-[var(--id-gold-deep)]", // كحلي إلى ذهبي
  "from-[var(--id-gold-deep)] to-[var(--id-gold)]", // ذهبي شامبانيا
  "from-[var(--id-navy-950)] to-[#4a3d22]", // كحلي إلى برونزي
  "from-[var(--id-navy-850)] to-[#2c4a6e]", // كحلي فولاذي
  "from-[#1c2a40] to-[var(--id-gold-ink)]", // كحلي إلى ذهبي داكن
  "from-[#5c4520] to-[var(--id-gold-deep)]", // برونزي
  "from-[var(--id-navy-950)] to-[var(--id-navy-700)]", // كحلي عميق
] as const;
export function tileFor(name: string) {
  const h = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return TILES[h % TILES.length];
}
// حرفان من الاسم بعد تجاهل الكلمات العامة (شركة، مؤسسة…)
const SKIP = new Set(["شركة", "مؤسسة", "مجموعة", "مكتب", "مصنع", "متجر", "شركه", "مؤسسه", "ال"]);
export function orgInitials(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w && !SKIP.has(w));
  const pick = words.length ? words : name.split(/\s+/);
  const letter = (w: string) => {
    const m = w.match(/^(وال|بال|لل|ال)(.+)$/);
    return m && m[2].length >= 2 ? m[2][0] : w[0];
  };
  return pick.slice(0, 2).map(letter).join("") || "؟";
}

// مؤشر صحة العميل (0–100) على طريقة أنظمة CRM العالمية (Customer Health Score)
export type Health = { score: number; level: "good" | "watch" | "risk"; reasons: string[] };
export function clientHealth(x: {
  status: string; lastContact: Date | null; lastActivity: Date | null; overdueTx: number; openTx: number;
  expiredDocs: number; expiringDocs: number; activeContracts: number; endedContracts: number; createdAt: Date;
  openComplaints?: number; lowSurveys?: number;
}): Health | null {
  if (x.status === "LEAD") return null;
  let score = 100;
  const reasons: string[] = [];
  const last = [x.lastContact, x.lastActivity].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? x.createdAt;
  const idle = Math.floor((Date.now() - last.getTime()) / DAY_MS);
  if (idle > 180) { score -= 35; reasons.push(`لا تواصل ولا نشاط منذ ${idle} يوماً`); }
  else if (idle > 90) { score -= 20; reasons.push(`آخر نشاط منذ ${idle} يوماً`); }
  else if (idle > 45) { score -= 8; reasons.push(`آخر نشاط منذ ${idle} يوماً`); }
  if (x.overdueTx) { score -= Math.min(30, x.overdueTx * 10); reasons.push(`${x.overdueTx} معاملة متأخرة`); }
  if (x.expiredDocs) { score -= 15; reasons.push(`${x.expiredDocs} مستند أو سجل منتهٍ`); }
  else if (x.expiringDocs) { score -= 5; reasons.push(`${x.expiringDocs} مستند ينتهي قريباً`); }
  if (x.openComplaints) { score -= Math.min(30, x.openComplaints * 15); reasons.push(x.openComplaints === 1 ? "شكوى مفتوحة" : `${x.openComplaints} شكاوى مفتوحة`); }
  if (x.lowSurveys) { score -= Math.min(20, x.lowSurveys * 10); reasons.push(x.lowSurveys === 1 ? "تقييم منخفض في استبيان حديث" : `${x.lowSurveys} تقييمات منخفضة حديثة`); }
  if (x.endedContracts && !x.activeContracts) { score -= 10; reasons.push("انتهى العقد دون تجديد"); }
  if (x.activeContracts) score += 5;
  if (x.openTx) score += 3;
  if (x.status === "INACTIVE") { score -= 20; reasons.push("العميل متوقف"); }
  score = Math.max(0, Math.min(100, score));
  return { score, level: score >= 75 ? "good" : score >= 50 ? "watch" : "risk", reasons };
}
export const HEALTH_LABELS = { good: "علاقة ممتازة", watch: "يحتاج متابعة", risk: "معرّض للفقد" } as const;
export const HEALTH_COLORS = { good: "#10B981", watch: "#D4A548", risk: "#E11D48" } as const;
