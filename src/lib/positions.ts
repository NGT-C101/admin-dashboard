import type { PositionLevel } from "@prisma/client";

export const POSITION_LEVEL_LABELS: Record<PositionLevel, string> = {
  EXECUTIVE: "الإدارة التنفيذية",
  SENIOR: "الإدارة العليا",
  DEPARTMENT: "مديرو الأقسام",
};
export const POSITION_LEVEL_STYLES: Record<PositionLevel, string> = {
  EXECUTIVE: "pos-card pos-exec from-[var(--id-navy-800)] to-[var(--id-navy-950)] text-white",
  SENIOR: "pos-card pos-senior from-[var(--id-navy-700)] to-[var(--id-navy-900)] text-white",
  DEPARTMENT: "pos-card pos-dept from-[var(--id-ivory-hi)] to-[var(--id-ivory)] text-[var(--id-ink)]",
};
