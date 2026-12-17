"use client";

// زر المحادثة في الترويسة مع عدد الرسائل غير المقروءة
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MessagesSquare } from "lucide-react";

const POLL_MS = 30_000;

export default function ChatButton() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/chat/unread", { cache: "no-store" });
      if (r.ok) setUnread((await r.json()).unread ?? 0);
    } catch { /* الشبكة غير متاحة مؤقتاً */ }
  }, []);
  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") load(); };
    const id = setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => { clearInterval(id); window.removeEventListener("focus", tick); };
  }, [load]);

  return (
    <Link href="/chat" prefetch={false} aria-label={unread ? `المحادثة، ${unread} رسالة غير مقروءة` : "المحادثة"}
      className="ng-top-btn relative focus-visible:outline-2 focus-visible:outline-gold-500">
      <MessagesSquare size={19} />
      {unread > 0 && (
        <span className="absolute -top-0.5 -left-0.5 h-5 min-w-5 rounded-full bg-emerald-600 px-1 text-center text-[11px] font-bold leading-5 text-white tabular-nums ring-2 ring-navy-950" aria-hidden="true">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
