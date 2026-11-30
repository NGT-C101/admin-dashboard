// نطاق المنشأة بألوان «نطاقات» الرسمية (مصمتة)
const COLORS: Record<string, { bg: string; fg: string }> = {
  "بلاتيني": { bg: "#8e9aaf", fg: "#ffffff" },
  "أخضر مرتفع": { bg: "#047857", fg: "#ffffff" },
  "أخضر متوسط": { bg: "#16a34a", fg: "#ffffff" },
  "أخضر منخفض": { bg: "#65a30d", fg: "#ffffff" },
  "أصفر": { bg: "#eab308", fg: "#1f1a17" },
  "أحمر": { bg: "#dc2626", fg: "#ffffff" },
};

export default function NitaqatBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-neutral-400">—</span>;
  const c = COLORS[value] ?? (value.includes("أخضر") ? COLORS["أخضر متوسط"] : { bg: "#e4ddd3", fg: "#584f47" });
  return <span className="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: c.bg, color: c.fg }}>{value}</span>;
}
