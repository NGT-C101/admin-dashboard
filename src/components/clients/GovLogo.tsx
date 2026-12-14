// شعار الجهة الحكومية (ملف ثابت) أو أيقونة بديلة بنفس المقاس
import { Landmark } from "lucide-react";
import { GOV, GOV_LOGO_WIDE, type GovKey, govLogoUrl } from "@/lib/gov-logos";

export default function GovLogo({ gov, size = 44 }: { gov: GovKey | null; size?: number }) {
  const url = gov ? govLogoUrl(gov) : null;
  const wide = !!url && GOV_LOGO_WIDE.has(gov!);
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-xl p-1 shadow-sm ring-1 ring-black/5" style={{ width: wide ? Math.round(size * 2) : size, height: size, background: url ? "#fff" : "#f6efe0" }}
      title={gov ? GOV[gov].name : undefined}>
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt={GOV[gov!].name} className="size-full object-contain" />
        : <Landmark size={Math.round(size * 0.5)} className="text-[#8a6d2f]" aria-hidden="true" />}
    </span>
  );
}
