"use client";

// تطبيق الجوال (PWA): تسجيل عامل الخدمة، وبطاقة «ثبّت التطبيق» على الجوال لمن لم يثبّته
// أندرويد/كروم: زر تثبيت مباشر. آيفون (سفاري): إرشاد «مشاركة ← إضافة إلى الشاشة الرئيسية». تُخفى 30 يوماً عند الإغلاق.
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const KEY = "ngt-install-dismissed";

export default function InstallApp() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    let dismissed = false;
    try { dismissed = Number(localStorage.getItem(KEY) ?? 0) > Date.now() - 30 * 86400000; } catch {}
    if (standalone || !mobile || dismissed) return;
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos) { setIos(true); setShow(true); }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); setShow(true); };
    const onInstalled = () => setShow(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  function close() {
    setShow(false);
    try { localStorage.setItem(KEY, String(Date.now())); } catch {}
  }
  async function install() {
    if (!evt) return;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === "accepted") setShow(false);
    setEvt(null);
  }

  if (!show || (!evt && !ios)) return null;
  return (
    <div role="dialog" aria-label="تثبيت تطبيق NGT" className="install-card print:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/app/icon-192.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-white">ثبّت تطبيق NGT على جوالك</p>
        {ios ? (
          <p className="text-xs leading-relaxed text-navy-100">اضغط زر المشاركة <Share size={13} className="inline align-[-2px] text-gold-300" aria-label="مشاركة" /> في سفاري، ثم اختر «إضافة إلى الشاشة الرئيسية».</p>
        ) : (
          <p className="text-xs text-navy-100">فتح أسرع بشاشة كاملة وأيقونة على الشاشة الرئيسية.</p>
        )}
      </div>
      {!ios && <button type="button" onClick={install} className="btn-primary !px-3 !py-2 text-xs"><Download size={15} aria-hidden="true" /> تثبيت</button>}
      <button type="button" onClick={close} className="grid size-8 shrink-0 place-items-center rounded-lg text-navy-100 hover:bg-white/10" aria-label="إغلاق"><X size={16} /></button>
    </div>
  );
}
