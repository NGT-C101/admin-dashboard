"use client";

// تبويبات بوابة العميل (تمرير أفقي على الجوال)
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { FileText, Home, Layers, MessageSquare, Send, ShieldCheck } from "lucide-react";

const TABS = [
  { path: "", label: "الرئيسية", Icon: Home },
  { path: "/transactions", label: "المعاملات", Icon: Layers },
  { path: "/invoices", label: "الفواتير والمستحقات", Icon: FileText },
  { path: "/licenses", label: "التراخيص والوثائق", Icon: ShieldCheck },
  { path: "/request", label: "اطلب خدمة", Icon: Send },
  { path: "/messages", label: "تواصل معنا", Icon: MessageSquare },
];

export default function PortalNav({ token, unread }: { token: string; unread: number }) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  // على الجوال: إظهار التبويب الحالي إن كان خارج الشاشة
  useEffect(() => { ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [pathname]);
  const base = `/portal/${token}`;
  const active = (p: string) => (p === "" ? pathname === base : pathname.startsWith(base + p) || (p === "/transactions" && pathname.startsWith(`${base}/tx/`)));
  return (
    <nav ref={ref} aria-label="أقسام البوابة" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {TABS.map(({ path, label, Icon }) => (
        <Link key={path} href={base + path} aria-current={active(path) ? "page" : undefined}
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${active(path) ? "bg-[#d4a548] text-[#0d1a3d]" : "text-white/85 hover:bg-white/10"}`}>
          <Icon size={16} aria-hidden="true" /> {label}
          {path === "/messages" && unread > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[11px] leading-5 text-white">{unread}</span>}
        </Link>
      ))}
    </nav>
  );
}
