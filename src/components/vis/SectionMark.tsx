"use client";

// يضع اسم القسم الحالي على <html data-sec> ليأخذ كل قسم طابعه البصري الخاص داخل الهوية الموحدة (CSS فقط)
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function SectionMark() {
  const path = usePathname();
  useEffect(() => {
    const sec = path.split("/")[1] || "home";
    document.documentElement.dataset.sec = sec;
  }, [path]);
  return null;
}
