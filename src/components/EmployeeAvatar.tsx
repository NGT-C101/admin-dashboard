import { initials } from "@/lib/hr";

// صورة الموظف إن وُجدت، وإلا الأحرف الأولى بلون ثابت لكل اسم
const COLORS = ["from-brand-700 to-brand-900", "from-neutral-600 to-neutral-800", "from-brand-500 to-brand-700", "from-[#8a6d3b] to-[#5c4724]", "from-[#3f5f74] to-[#24394a]"];
const SIZES = { sm: "w-8 h-8 text-xs", md: "w-12 h-12 text-base", lg: "w-20 h-20 text-2xl", xl: "w-32 h-32 text-4xl" } as const;

export function photoUrl(e: { id: string; photoKey?: string | null; photoUpdatedAt?: Date | null }) {
  return e.photoKey ? `/api/employees/${e.id}/photo?v=${e.photoUpdatedAt?.getTime() ?? 0}` : null;
}

export default function EmployeeAvatar({ name, size = "md", photo, square }: { name: string; size?: keyof typeof SIZES; photo?: string | null; square?: boolean }) {
  const hash = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  const shape = square ? "rounded-2xl" : "rounded-full";
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={name} className={`${SIZES[size]} ${shape} shrink-0 object-cover shadow-sm bg-neutral-100`} loading="lazy" />;
  }
  return (
    <div className={`${SIZES[size]} ${shape} shrink-0 bg-gradient-to-br ${COLORS[hash % COLORS.length]} text-white font-bold flex items-center justify-center shadow-sm`} aria-hidden="true">
      {initials(name)}
    </div>
  );
}
