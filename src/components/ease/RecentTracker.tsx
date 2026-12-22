"use client";

// يسجّل الصفحة المفتوحة في «آخر ما فتحته» بعنوانها الظاهر
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { pushRecent, recentKind } from "./recent";

export default function RecentTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const kind = recentKind(pathname);
    if (!kind) return;
    const t = setTimeout(() => {
      const h1 = document.querySelector(".app-shell main h1");
      const title = (h1?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 90);
      if (title) pushRecent({ href: pathname, title, kind });
    }, 700);
    return () => clearTimeout(t);
  }, [pathname]);
  return null;
}
