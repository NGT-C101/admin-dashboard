"use client";

// تطبيق الجوال (PWA): تسجيل عامل الخدمة، وبطاقة «ثبّت التطبيق» على الجوال لمن لم يثبّته
// أندرويد/كروم: زر تثبيت مباشر. آيفون (سفاري): إرشاد «مشاركة ← إضافة إلى الشاشة الرئيسية». تُخفى 30 يوماً عند الإغلاق.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, Download, Share, X } from "lucide-react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const KEY = "ngt-install-dismissed";
const PUSH_KEY = "ngt-push-dismissed";
const recently = (k: string, days: number) => { try { return Number(localStorage.getItem(k) ?? 0) > Date.now() - days * 86400000; } catch { return false; } };

export default function InstallApp() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);
  const [askPush, setAskPush] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    // داخل التطبيق المثبّت: اقتراح تفعيل إشعارات الجوال مرة كل 14 يوماً حتى يقرر الموظف
    if (standalone && "PushManager" in window && "Notification" in window && Notification.permission === "default" && !recently(PUSH_KEY, 14)) setAskPush(true);
    if (standalone || !mobile || recently(KEY, 30)) return;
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

  if (askPush && pathname !== "/notifications/mobile") {
    const later = () => { setAskPush(false); try { localStorage.setItem(PUSH_KEY, String(Date.now())); } catch {} };
    return (
      <div role="dialog" aria-label="تفعيل إشعارات الجوال" className="install-card print:hidden">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold-500/15 text-gold-300"><BellRing size={22} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">فعّل إشعارات الجوال</p>
          <p className="text-xs leading-relaxed text-navy-100">ليصلك تنبيه عند إسناد معاملة إليك أو اقتراب موعد، ولو كان التطبيق مغلقاً.</p>
        </div>
        <Link href="/notifications/mobile" prefetch={false} onClick={later} className="btn-primary !px-3 !py-2 text-xs">تفعيل</Link>
        <button type="button" onClick={later} className="grid size-8 shrink-0 place-items-center rounded-lg text-navy-100 hover:bg-white/10" aria-label="لاحقاً"><X size={16} /></button>
      </div>
    );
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
