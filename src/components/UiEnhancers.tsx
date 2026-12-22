"use client";

// تحسينات بصرية عامة لا تغيّر البيانات:
// - الشريط العلوي يصبح زجاجياً أوضح مع خط ذهبي عند التمرير
// - رسائل «لا توجد …» (الحالات الفارغة) تأخذ أيقونة هادئة متحركة
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

const EMPTY_START = /^(لا (توجد|يوجد|معاملات|بيانات|نتائج|سجلات|إشعارات|مهام|طلبات)|لم (تُضف|يُضف|تُسجَّل|يُسجَّل|تصل|يتم))/;
const CANDIDATES = ".app-shell main :is(p, td[colspan], div.ng-empty, li)";

function markEmpty() {
  document.querySelectorAll<HTMLElement>(CANDIDATES).forEach((el) => {
    if (el.dataset.empty !== undefined) return;
    const text = (el.textContent ?? "").trim();
    // رسالة قصيرة فقط، وفي سطر مستقل (لا داخل جمل أو بطاقات كبيرة)
    const ok = text.length > 0 && text.length < 160 && EMPTY_START.test(text) && el.querySelectorAll("p, div, table, ul, form, input, select").length === 0;
    const centered = el.matches("td[colspan], .ng-empty, .text-center, [class*='p-6'], [class*='p-8'], [class*='py-6'], [class*='py-8']");
    el.dataset.empty = ok && centered ? "1" : "";
  });
}

export default function UiEnhancers() {
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (scrollY > 8) root.dataset.scrolled = "1"; else delete root.dataset.scrolled; });
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => { removeEventListener("scroll", on); cancelAnimationFrame(raf); delete root.dataset.scrolled; };
  }, []);

  useEffect(() => {
    markEmpty();
    // محتوى يظهر بعد التحميل (تبويبات، نتائج بحث، تحديث بعد الحفظ)
    const main = document.querySelector(".app-shell main");
    if (!main) return;
    let t = 0;
    const obs = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(markEmpty, 120); });
    obs.observe(main, { childList: true, subtree: true });
    return () => { obs.disconnect(); clearTimeout(t); };
  }, [pathname, search]);

  return null;
}
