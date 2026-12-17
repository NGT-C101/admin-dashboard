"use client";

// زر تبديل لغة البوابة (يعود لنفس الصفحة)
import { usePathname } from "next/navigation";
import { Languages } from "lucide-react";

export default function PortalLang({ token, label, to }: { token: string; label: string; to: "ar" | "en" }) {
  const pathname = usePathname();
  return (
    <a href={`/portal/${token}/lang?l=${to}&next=${encodeURIComponent(pathname)}`} lang={to} hrefLang={to}
      className="flex items-center gap-1 rounded-lg border border-white/25 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/10">
      <Languages size={14} aria-hidden="true" /> {label}
    </a>
  );
}
