"use client";

// تطبيق العملاء: تثبيت البوابة على الجوال كتطبيق، وتفعيل إشعار عام عند تحديث معاملة أو صدور فاتورة أو رد فريقنا
import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, Download, Share, X } from "lucide-react";
import { portalPushKey, portalRemovePush, portalSavePush } from "@/app/portal/push-actions";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Push = "hidden" | "off" | "on" | "denied" | "ios-install";
const KEY = "ngt-portal-install-dismissed";

function b64ToBytes(b64: string) {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
function deviceName() {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "جهاز";
}
async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export default function PortalApp({ token }: { token: string }) {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [install, setInstall] = useState(false);
  const [push, setPush] = useState<Push>("hidden");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua);
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    let dismissed = false;
    try { dismissed = Number(localStorage.getItem(KEY) ?? 0) > Date.now() - 30 * 86400000; } catch {}
    if (!standalone && mobile && !dismissed && isIos && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) { setIos(true); setInstall(true); }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); if (!dismissed) setInstall(true); };
    const onInstalled = () => setInstall(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    (async () => {
      if (!("serviceWorker" in navigator)) return;
      const reg = await registration();
      if (!("PushManager" in window) || !("Notification" in window)) { if (isIos && !standalone) setPush("ios-install"); return; }
      if (Notification.permission === "denied") { setPush("denied"); return; }
      const sub = await reg.pushManager.getSubscription();
      setPush(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => {});
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const closeInstall = () => { setInstall(false); try { localStorage.setItem(KEY, String(Date.now())); } catch {} };
  const doInstall = async () => {
    if (!evt) return;
    await evt.prompt();
    if ((await evt.userChoice).outcome === "accepted") setInstall(false);
    setEvt(null);
  };

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setPush(perm === "denied" ? "denied" : "off"); return; }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const key = await portalPushKey(token);
      if (!key) { setMsg({ ok: false, text: "الرابط غير صالح أو أُوقف." }); return; }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      const j = sub.toJSON();
      const r = await portalSavePush(token, { endpoint: j.endpoint, keys: j.keys, device: deviceName() });
      if (!r.ok) { setMsg({ ok: false, text: r.error ?? "تعذّر التفعيل" }); return; }
      setPush("on");
      setMsg({ ok: true, text: "فُعّلت الإشعارات. سيصلكم تنبيه عند تحديث معاملاتكم أو صدور فاتورة أو رد فريقنا." });
    } catch {
      setMsg({ ok: false, text: "تعذّر تفعيل الإشعارات على هذا الجهاز. يرجى المحاولة مرة أخرى." });
    }
  });

  const disable = () => start(async () => {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) await portalRemovePush(token, sub.endpoint);
    setPush("off");
    setMsg({ ok: true, text: "أُوقفت الإشعارات على هذا الجهاز." });
  });

  const showInstall = install && (evt || ios);
  if (!showInstall && push === "hidden" && !msg) return null;
  return (
    <div className="space-y-2 print:hidden">
      {showInstall && (
        <div role="dialog" aria-label="تثبيت تطبيق العملاء" className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app/client-192.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">ثبّتوا البوابة كتطبيق على الجوال</p>
            {ios
              ? <p className="text-xs leading-relaxed text-white/80">اضغطوا زر المشاركة <Share size={13} className="inline align-[-2px]" aria-label="مشاركة" /> في سفاري، ثم «إضافة إلى الشاشة الرئيسية».</p>
              : <p className="text-xs text-white/80">فتح أسرع بأيقونة على الشاشة الرئيسية، مع إشعارات بالتحديثات.</p>}
          </div>
          {!ios && <button type="button" onClick={doInstall} className="flex shrink-0 items-center gap-1 rounded-xl bg-[#d4a548] px-3 py-2 text-xs font-bold text-[#0d1a3d]"><Download size={15} aria-hidden="true" /> تثبيت</button>}
          <button type="button" onClick={closeInstall} className="grid size-8 shrink-0 place-items-center rounded-lg text-white/80 hover:bg-white/10" aria-label="إغلاق"><X size={16} /></button>
        </div>
      )}
      {push === "off" && (
        <button type="button" onClick={enable} disabled={pending} className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#d4a548]/50 px-3 py-2 text-sm font-medium text-[#e7cf95] hover:bg-white/10 disabled:opacity-60">
          <BellRing size={16} aria-hidden="true" /> {pending ? "جارٍ التفعيل…" : "فعّلوا الإشعارات على هذا الجهاز"}
        </button>
      )}
      {push === "on" && (
        <div className="flex items-center justify-between gap-2 text-xs text-white/80">
          <span className="flex items-center gap-1.5"><BellRing size={14} aria-hidden="true" className="text-[#e7cf95]" /> الإشعارات مفعّلة على هذا الجهاز</span>
          <button type="button" onClick={disable} disabled={pending} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10"><BellOff size={13} aria-hidden="true" /> إيقاف</button>
        </div>
      )}
      {push === "ios-install" && !showInstall && <p className="text-xs text-white/75">لتصلكم الإشعارات على آيفون: ثبّتوا البوابة على الشاشة الرئيسية وافتحوها من الأيقونة.</p>}
      {push === "denied" && <p className="text-xs text-white/75">الإشعارات محظورة لهذا الموقع؛ يمكن السماح بها من إعدادات المتصفح أو الجهاز.</p>}
      {msg && <p role="status" className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}
