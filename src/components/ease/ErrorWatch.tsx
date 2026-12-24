"use client";

import { useEffect } from "react";

// يرسل أخطاء JavaScript في متصفح الموظف إلى «سجل الأخطاء» (5 كحد أقصى لكل صفحة، بدون تكرار)
export function reportClientError(message: string, stack?: string, digest?: string) {
  try {
    const w = window as unknown as { __errSent?: Set<string> };
    w.__errSent ??= new Set();
    if (w.__errSent.size >= 5 || w.__errSent.has(message)) return;
    w.__errSent.add(message);
    const body = JSON.stringify({ m: message.slice(0, 400), p: location.pathname, s: stack?.slice(0, 2500), d: digest });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/client-error", new Blob([body], { type: "application/json" }));
    else void fetch("/api/client-error", { method: "POST", body, keepalive: true });
  } catch { /* */ }
}

export default function ErrorWatch() {
  useEffect(() => {
    const onErr = (e: ErrorEvent) => {
      // أخطاء الإضافات والسكربتات الخارجية بلا تفاصيل لا تفيد
      if (!e.message || e.message === "Script error." || /^chrome-extension:|^moz-extension:|^safari/.test(e.filename ?? "")) return;
      if (/ResizeObserver loop/.test(e.message)) return;
      reportClientError(e.message, (e.error as Error | undefined)?.stack);
    };
    const onRej = (e: PromiseRejectionEvent) => {
      const r = e.reason as Error | string | undefined;
      const msg = typeof r === "string" ? r : r?.message;
      if (!msg || /AbortError|Failed to fetch|Load failed|NetworkError/.test(msg)) return;
      reportClientError(`Unhandled: ${msg}`, typeof r === "object" ? r?.stack : undefined);
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); };
  }, []);
  return null;
}
