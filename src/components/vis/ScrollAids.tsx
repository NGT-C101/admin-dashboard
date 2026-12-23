"use client";

// زر «للأعلى» وشريط تقدّم رفيع أعلى الشاشة — يظهران فقط في الصفحات الطويلة
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp } from "lucide-react";

export default function ScrollAids() {
  const pathname = usePathname();
  const [pct, setPct] = useState(0);
  const [show, setShow] = useState(false);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - innerHeight;
        const long = max > innerHeight * 0.8;
        setPct(long ? Math.min(100, (scrollY / max) * 100) : 0);
        setShow(long && scrollY > innerHeight * 0.9);
      });
    };
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, [pathname]);
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
  return (
    <>
      <div className="sa-progress print:hidden" aria-hidden="true" style={{ transform: `scaleX(${pct / 100})` }} />
      <button type="button" className={`sa-top print:hidden ${show ? "is-on" : ""}`} onClick={() => scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" })} aria-label="العودة لأعلى الصفحة" tabIndex={show ? 0 : -1}>
        <ArrowUp size={18} />
      </button>
    </>
  );
}
