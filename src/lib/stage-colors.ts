// ألوان مراحل المعاملات (قرار المالك: كل مرحلة لونها، ويختاره مدير النظام من الإعدادات)
import type { StageKind } from "@prisma/client";

export const STAGE_PALETTE: Record<string, { name: string; solid: string; soft: string; text: string; ring: string }> = {
  slate:   { name: "رمادي أزرق", solid: "#64748b", soft: "#f1f5f9", text: "#334155", ring: "#cbd5e1" },
  sky:     { name: "سماوي",      solid: "#0284c7", soft: "#f0f9ff", text: "#0369a1", ring: "#bae6fd" },
  blue:    { name: "أزرق",       solid: "#2563eb", soft: "#eff6ff", text: "#1d4ed8", ring: "#bfdbfe" },
  indigo:  { name: "نيلي",       solid: "#4f46e5", soft: "#eef2ff", text: "#4338ca", ring: "#c7d2fe" },
  violet:  { name: "بنفسجي",     solid: "#7c3aed", soft: "#f5f3ff", text: "#6d28d9", ring: "#ddd6fe" },
  amber:   { name: "كهرماني",    solid: "#d97706", soft: "#fffbeb", text: "#b45309", ring: "#fde68a" },
  orange:  { name: "برتقالي",    solid: "#ea580c", soft: "#fff7ed", text: "#c2410c", ring: "#fed7aa" },
  cyan:    { name: "تركوازي",    solid: "#0891b2", soft: "#ecfeff", text: "#0e7490", ring: "#a5f3fc" },
  teal:    { name: "فيروزي",     solid: "#0d9488", soft: "#f0fdfa", text: "#0f766e", ring: "#99f6e4" },
  emerald: { name: "زمردي",      solid: "#059669", soft: "#ecfdf5", text: "#047857", ring: "#a7f3d0" },
  green:   { name: "أخضر",       solid: "#16a34a", soft: "#f0fdf4", text: "#15803d", ring: "#bbf7d0" },
  gold:    { name: "ذهبي",       solid: "#b8862f", soft: "#fbf1d9", text: "#8f6620", ring: "#f0d08a" },
  rose:    { name: "وردي",       solid: "#e11d48", soft: "#fff1f2", text: "#be123c", ring: "#fecdd3" },
  red:     { name: "أحمر",       solid: "#dc2626", soft: "#fef2f2", text: "#b91c1c", ring: "#fecaca" },
};

// التدرج المبدئي للمراحل الجارية بالترتيب (من البداية للنهاية)
export const OPEN_GRADIENT = ["slate", "sky", "blue", "indigo", "violet", "amber", "cyan", "teal"];

export function stageColor(s: { kind: StageKind; color?: string | null }) {
  if (s.color && STAGE_PALETTE[s.color]) return STAGE_PALETTE[s.color];
  return STAGE_PALETTE[s.kind === "DONE" ? "emerald" : s.kind === "CANCELLED" ? "rose" : "sky"];
}
