"use client";

// كارت معاينة صغير عند المرور بالماوس على رابط معاملة أو عميل (بعد نصف ثانية) — بنفس صلاحيات الصفحة
import { useEffect, useRef, useState } from "react";

type Peek = { kind: "tx" | "client"; title: string; no?: string; stage: string; color: string; lines: string[]; late?: boolean; confidential?: boolean };
const RX = /^\/(requests\/all|clients\/directory)\/[a-z0-9]{20,40}$/;
const cache = new Map<string, Peek | null>();

export default function PeekCards() {
  const [card, setCard] = useState<{ p: Peek; x: number; y: number; below: boolean } | null>(null);
  const timer = useRef(0);
  const cur = useRef<string>("");

  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const hide = () => { clearTimeout(timer.current); cur.current = ""; setCard(null); };
    const over = (e: PointerEvent) => {
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>(".app-shell main a[href]");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (!RX.test(href) || href === location.pathname || a.closest("[data-no-peek], .tx-passport, nav")) return;
      if (href === cur.current) return;
      cur.current = href;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        let p = cache.get(href);
        if (p === undefined) {
          try {
            const r = await fetch(`/api/peek?href=${encodeURIComponent(href)}`, { cache: "no-store" });
            p = r.ok ? await r.json() : null;
          } catch { p = null; }
          cache.set(href, p ?? null);
        }
        if (!p || cur.current !== href || !a.isConnected) return;
        const rc = a.getBoundingClientRect();
        const below = rc.top < 200;
        setCard({ p, x: Math.min(innerWidth - 170, Math.max(170, rc.left + rc.width / 2)), y: below ? rc.bottom + 10 : rc.top - 10, below });
      }, 520);
    };
    const out = (e: PointerEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      const to = (e.relatedTarget as Element | null)?.closest?.("a[href]");
      if (a && a !== to) hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("pointerdown", hide);
    return () => {
      document.removeEventListener("pointerover", over); document.removeEventListener("pointerout", out);
      window.removeEventListener("scroll", hide); window.removeEventListener("pointerdown", hide);
    };
  }, []);

  if (!card) return null;
  const { p } = card;
  return (
    <div className={`peek ${card.below ? "is-below" : ""}`} style={{ left: card.x, top: card.y }} role="tooltip">
      <div className="peek-top">
        <span className="peek-stage" style={{ "--c": p.color } as React.CSSProperties}>{p.stage}</span>
        {p.no && <span className="peek-no" dir="ltr">{p.no}</span>}
      </div>
      <b className="peek-title">{p.title}</b>
      {p.lines.map((l) => <span key={l} className="peek-line">{l}</span>)}
      {(p.late || p.confidential) && (
        <span className="peek-flags">{p.late && <i className="is-late">متأخرة</i>}{p.confidential && <i>سرية</i>}</span>
      )}
    </div>
  );
}
