import { orgInitials, tileFor } from "@/lib/crm";

// مربع العميل أو الشركة: الشعار على خلفية بيضاء، أو مربع بتدرج إبداعي من هوية NGT مع الأحرف الأولى
const SIZES = { sm: "size-9 text-sm rounded-xl", md: "size-12 text-base rounded-xl", lg: "size-16 text-xl rounded-2xl", xl: "size-32 text-4xl rounded-3xl" } as const;

export default function OrgTile({ name, logo, size = "md", ring }: { name: string; logo?: string | null; size?: keyof typeof SIZES; ring?: boolean }) {
  const base = `${SIZES[size]} shrink-0 ${ring ? "ring-4 ring-gold-500/70" : ""}`;
  if (logo) {
    return (
      <span className={`${base} flex items-center justify-center overflow-hidden bg-white p-[8%] shadow-sm`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt={name} className="h-full w-full object-contain" loading="lazy" />
      </span>
    );
  }
  return (
    <span className={`${base} relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${tileFor(name)} font-display font-extrabold text-white shadow-sm`} aria-hidden="true">
      {/* زخرفة هندسية خفيفة */}
      <span className="absolute -left-2 -top-2 size-[45%] rotate-45 rounded-md bg-white/10" />
      <span className="absolute -bottom-3 -right-3 size-[55%] rotate-45 rounded-lg bg-black/10" />
      <span className="relative">{orgInitials(name)}</span>
    </span>
  );
}
