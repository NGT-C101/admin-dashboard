"use client";

// تحسينات بصرية عامة لا تغيّر البيانات:
// - الشريط العلوي يصبح زجاجياً أوضح مع خط ذهبي عند التمرير
// - رسائل «لا توجد …» (الحالات الفارغة) تأخذ أيقونة هادئة متحركة
// - الصور تظهر بتلاشٍ ناعم بعد تحميلها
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

// الصور (شعارات الجهات، صور الموظفين، المرفقات) تظهر بتلاشٍ ناعم بعد تحميلها بدل ظهورها مجزّأة
function fadeImages() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;
  document.querySelectorAll<HTMLImageElement>(".app-shell main img:not([data-fx])").forEach((img) => {
    img.dataset.fx = "1";
    if (img.complete) return;
    img.classList.add("fx-img-wait");
    const done = () => { img.classList.remove("fx-img-wait"); img.classList.add("fx-img-in"); };
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
    setTimeout(done, 4000); // أمان: لا تبقى صورة مخفية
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

  // تاريخ ووقت الطباعة في رأس وتذييل الورقة يُكتب لحظة الطباعة
  useEffect(() => {
    const stamp = () => {
      const t = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Riyadh" }).format(new Date());
      document.querySelectorAll("[data-print-stamp]").forEach((el) => { el.textContent = t; });
    };
    stamp();
    addEventListener("beforeprint", stamp);
    return () => removeEventListener("beforeprint", stamp);
  }, []);

  useEffect(() => {
    markEmpty();
    fadeImages();
    // محتوى يظهر بعد التحميل (تبويبات، نتائج بحث، تحديث بعد الحفظ)
    const main = document.querySelector(".app-shell main");
    if (!main) return;
    let t = 0;
    const obs = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => { markEmpty(); fadeImages(); }, 120); });
    obs.observe(main, { childList: true, subtree: true });
    return () => { obs.disconnect(); clearTimeout(t); };
  }, [pathname, search]);

  return null;
}
