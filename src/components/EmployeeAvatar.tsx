import { initials } from "@/lib/hr";

// صورة الموظف إن وُجدت، وإلا الأحرف الأولى بلون ثابت لكل اسم
// درجات من هوية المنصة (كحلي وذهبي) — لون ثابت لكل اسم
const COLORS = ["from-[#1c2d5e] to-[var(--id-navy-900)] text-[#f3dc9b]", "from-[var(--id-gold)] to-[#8f6a26] text-[#1a1408]", "from-[#2b4a7a] to-[#142650] text-[var(--id-gold-hi)]", "from-[#e3c77f] to-[var(--id-gold-deep)] text-[#2a1d06]", "from-[#3f5f74] to-[#1f3445] text-[#f3dc9b]", "from-[var(--id-gold-ink)] to-[#3d2b08] text-[var(--id-gold-hi)]"];
const SIZES = { sm: "w-8 h-8 text-xs", md: "w-12 h-12 text-base", lg: "w-20 h-20 text-2xl", xl: "w-32 h-32 text-4xl" } as const;

export function photoUrl(e: { id: string; photoKey?: string | null; photoUpdatedAt?: Date | null }) {
  return e.photoKey ? `/api/employees/${e.id}/photo?v=${e.photoUpdatedAt?.getTime() ?? 0}` : null;
}

export default function EmployeeAvatar({ name, size = "md", photo, square }: { name: string; size?: keyof typeof SIZES; photo?: string | null; square?: boolean }) {
  const hash = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  const shape = square ? "rounded-2xl" : "rounded-full";
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={name} className={`${SIZES[size]} ${shape} shrink-0 object-cover shadow-sm bg-neutral-100 ring-2 ring-[var(--id-gold)]/35`} loading="lazy" />;
  }
  return (
    <div className={`${SIZES[size]} ${shape} shrink-0 bg-gradient-to-br ${COLORS[hash % COLORS.length]} font-bold flex items-center justify-center shadow-sm ring-2 ring-[var(--id-gold)]/35`} aria-hidden="true">
      {initials(name)}
    </div>
  );
}
