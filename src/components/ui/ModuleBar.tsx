"use client";

// خط ملوّن بلون القسم تحت عنوان الصفحة (ذهبي في الصفحات العامة)
import { usePathname } from "next/navigation";
import { moduleColor, moduleOfPath } from "@/lib/module-colors";

export default function ModuleBar() {
  const c = moduleColor(moduleOfPath(usePathname()));
  return <span aria-hidden="true" className="module-bar mt-2 block h-1 w-16 rounded-full" style={{ background: c ? `linear-gradient(90deg, ${c.from}, ${c.solid})` : "linear-gradient(90deg, #f0d08a, #b8862f)" }} />;
}
