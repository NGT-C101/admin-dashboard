// الخط الجانبي بلون الحالة على البطاقات (قرار المالك: بطاقة بيضاء + خط جانبي بلون الحالة)
// يُستنتج اللون من أنماط الشارات الموجودة (مثل "bg-emerald-50 text-emerald-700 …") حتى تبقى الشارة والخط بنفس اللون.
const HEX: Record<string, string> = {
  amber: "#d97706", yellow: "#ca8a04", orange: "#ea580c", sky: "#0284c7", blue: "#2563eb", indigo: "#4f46e5", violet: "#7c3aed",
  emerald: "#059669", green: "#16a34a", teal: "#0d9488", cyan: "#0891b2", rose: "#e11d48", red: "#dc2626",
  neutral: "#a49a8f", slate: "#64748b", gray: "#a49a8f", gold: "#b8862f", navy: "#1b2e5c", brand: "#7d0000",
};

export function stripeColor(badgeClasses: string) {
  const m = badgeClasses.match(/(?:^|\s)text-([a-z]+)-\d{2,3}/) ?? badgeClasses.match(/(?:^|\s)bg-([a-z]+)-\d{2,3}/);
  return (m && HEX[m[1]]) || HEX.neutral;
}

// style جاهز للبطاقة: خط بعرض 4px على الجانب الأيمن (بداية السطر في العربية)
export const stripe = (badgeClasses: string) => ({ borderRight: `4px solid ${stripeColor(badgeClasses)}` });
