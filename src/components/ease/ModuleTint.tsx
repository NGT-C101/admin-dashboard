"use client";

// لون خفيف للقسم الحالي: توهج هادئ أعلى الصفحة بلون القسم (من ألوان الأقسام المعتمدة)
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { moduleColor, moduleOfPath } from "@/lib/module-colors";

export default function ModuleTint() {
  const pathname = usePathname();
  useEffect(() => {
    const c = moduleColor(moduleOfPath(pathname));
    const root = document.documentElement;
    if (c) root.style.setProperty("--mod", c.solid);
    else root.style.removeProperty("--mod");
  }, [pathname]);
  return null;
}

// يسجّل أن شاشة البداية ظهرت في هذه الجلسة، فلا تظهر مرة أخرى عند إعادة التحميل
export function BootFlag() {
  useEffect(() => { try { sessionStorage.setItem("ngt-boot", "1"); } catch { /* لا شيء */ } }, []);
  return null;
}
