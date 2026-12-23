"use client";

// - قياس سرعة فتح الصفحات (يُرسل المسار والزمن فقط، مرة لكل فتح صفحة)
// - تسجيل الطباعة/حفظ PDF في سجل التدقيق
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { logPrint } from "@/app/(dashboard)/print-log-action";

function send(p: string, ms: number, k: "load" | "nav") {
  const body = JSON.stringify({ p, ms: Math.round(ms), k });
  if (navigator.sendBeacon) navigator.sendBeacon("/api/perf", new Blob([body], { type: "application/json" }));
  else void fetch("/api/perf", { method: "POST", body, keepalive: true });
}

export default function PageWatch() {
  const pathname = usePathname();
  const navStart = useRef<number | null>(null);
  const first = useRef(true);

  // فتح أول: من بداية الطلب حتى اكتمال الصفحة
  useEffect(() => {
    const report = () => {
      const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (n && n.domContentLoadedEventEnd > 0) send(location.pathname, n.domContentLoadedEventEnd, "load");
    };
    if (document.readyState === "complete") setTimeout(report, 0);
    else addEventListener("load", () => setTimeout(report, 0), { once: true });

    // بداية التنقل الداخلي: نقرة على رابط داخلي
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return;
      if (a.pathname === location.pathname) return;
      navStart.current = performance.now();
    };
    const onPrint = () => { void logPrint(location.pathname, document.title); };
    document.addEventListener("click", onClick, true);
    addEventListener("beforeprint", onPrint);
    return () => { document.removeEventListener("click", onClick, true); removeEventListener("beforeprint", onPrint); };
  }, []);

  // نهاية التنقل الداخلي: ظهور الصفحة الجديدة
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t0 = navStart.current;
    navStart.current = null;
    if (t0 == null) return;
    requestAnimationFrame(() => requestAnimationFrame(() => send(pathname, performance.now() - t0, "nav")));
  }, [pathname]);

  return null;
}
