"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { markNotificationRead } from "./actions";

const AT = 80; // مسافة السحب اللازمة (px)

// فتح الإشعار: يُعلَّم كمقروء ثم ينتقل إلى صفحته — وعلى الجوال: سحب الإشعار جانباً يعلّمه مقروءاً دون فتحه
export default function OpenNotification({ id, href, unread, className, children }: {
  id: string; href: string; unread: boolean; className?: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const [dx, setDx] = useState(0);
  const [done, setDone] = useState(false);
  const g = useRef<{ x: number; y: number; mode: "?" | "h" | "v"; moved: boolean } | null>(null);
  const can = unread && !done;

  return (
    <div className={`nt-swipe ${dx ? "is-moving" : ""}`} style={{ "--sw": String(Math.min(1, Math.abs(dx) / AT)) } as React.CSSProperties}>
      {can && <span className="nt-swipe-bg" aria-hidden="true"><Check size={18} /> تعليم كمقروء</span>}
      <a href={href} className={`${className ?? ""} nt-swipe-fg`} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onTouchStart={(e) => { if (!can || e.touches.length !== 1) return; g.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: "?", moved: false }; }}
        onTouchMove={(e) => {
          const s = g.current; if (!s) return;
          const mx = e.touches[0].clientX - s.x, my = e.touches[0].clientY - s.y;
          if (s.mode === "?") { if (Math.abs(mx) < 10 && Math.abs(my) < 10) return; s.mode = Math.abs(mx) > Math.abs(my) * 1.4 ? "h" : "v"; }
          if (s.mode !== "h") return;
          s.moved = true;
          setDx(Math.sign(mx) * Math.min(Math.abs(mx) * 0.7, 130));
        }}
        onTouchEnd={() => {
          const s = g.current; g.current = null;
          if (!s?.moved) { setDx(0); return; }
          if (Math.abs(dx) >= AT) {
            navigator.vibrate?.(8);
            setDone(true);
            markNotificationRead(id).then(() => router.refresh()).catch(() => setDone(false));
          }
          setDx(0);
        }}
        onClick={async (e) => {
          if (dx) { e.preventDefault(); return; }
          if (e.metaKey || e.ctrlKey || e.shiftKey) { if (unread) markNotificationRead(id).catch(() => {}); return; }
          e.preventDefault();
          if (unread) await markNotificationRead(id).catch(() => {});
          router.push(href);
        }}>
        {children}
      </a>
    </div>
  );
}
