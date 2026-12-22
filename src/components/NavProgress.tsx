"use client";

// شريط تقدّم ذهبي أعلى الصفحة أثناء الانتقال بين الصفحات (بديل خفيف عن loading.tsx الذي يسبب جلب كل الروابط مسبقاً ويثقل الخادم)
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [on, setOn] = useState(false);

  // انتهى الانتقال: تغيّر المسار أو الاستعلام
  useEffect(() => { setOn(false); }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // نفس الصفحة أو رابط داخلي (#)
      if (a.closest("[data-no-progress]") || a.getAttribute("href")?.startsWith("#")) return;
      setOn(true);
    };
    // مرحلة الالتقاط: قبل أن يلغي مكوّن Link الحدث
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // أمان: رابط ينزّل ملفاً أو انتقال أُلغي — لا يبقى الشريط ظاهراً
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 8000);
    return () => clearTimeout(t);
  }, [on]);

  // تخفيت الصفحة الحالية ولمعان ذهبي عليها أثناء الانتقال (CSS على html[data-navigating])
  useEffect(() => {
    const el = document.documentElement;
    if (on) el.dataset.navigating = "1"; else delete el.dataset.navigating;
    return () => { delete el.dataset.navigating; };
  }, [on]);

  return on ? <div className="nav-progress" role="progressbar" aria-label="جارٍ تحميل الصفحة" /> : null;
}
