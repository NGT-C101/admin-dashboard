"use client";

// إضافات الجوال: زر «+» عائم لإضافة معاملة بسرعة، والسحب لأسفل للتحديث داخل التطبيق المثبّت
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus, RotateCw } from "lucide-react";

const FAB_PATHS = ["/", "/requests/today", "/requests/all", "/requests/tracking"];
const PULL = 72; // المسافة اللازمة للتحديث (px)

export default function MobileExtras({ canAddTx }: { canAddTx: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [dy, setDy] = useState(0);
  const [pending, start] = useTransition();
  const startY = useRef<number | null>(null);
  const pulled = useRef(0);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    const blocked = (t: EventTarget | null) => t instanceof Element && !!t.closest("dialog, [role=dialog], textarea, .overflow-y-auto, .overflow-auto");
    const onStart = (e: TouchEvent) => { startY.current = window.scrollY <= 0 && e.touches.length === 1 && !blocked(e.target) ? e.touches[0].clientY : null; };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const d = e.touches[0].clientY - startY.current;
      pulled.current = d <= 0 || window.scrollY > 0 ? 0 : Math.min(d * 0.5, PULL * 1.4);
      setDy(pulled.current);
    };
    const onEnd = () => {
      if (startY.current === null) return;
      startY.current = null;
      if (pulled.current >= PULL) start(() => router.refresh());
      pulled.current = 0;
      setDy(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  const showPull = dy > 4 || pending;
  return (
    <>
      {showPull && (
        <div className="m-ptr" style={{ transform: `translate(-50%, ${pending ? PULL * 0.6 : dy * 0.8}px)` }} role="status" aria-label={pending ? "جارٍ التحديث" : "اسحب للتحديث"}>
          <RotateCw size={18} aria-hidden="true" className={pending ? "animate-spin" : ""} style={pending ? undefined : { transform: `rotate(${dy * 4}deg)`, opacity: Math.min(1, dy / PULL) }} />
        </div>
      )}
      {canAddTx && FAB_PATHS.includes(pathname) && (
        <Link href="/requests/all/new" prefetch={false} className="m-fab" aria-label="معاملة جديدة"><Plus size={26} aria-hidden="true" /></Link>
      )}
    </>
  );
}
