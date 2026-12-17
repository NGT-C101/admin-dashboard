"use client";

// تفعيل إشعارات الجوال على هذا الجهاز وإيقافها وإرسال إشعار تجريبي
import { useEffect, useState, useTransition } from "react";
import { BellRing, BellOff, Send, Smartphone } from "lucide-react";
import { pushPublicKey, removePushSubscription, savePushSubscription, sendTestPush } from "@/app/(dashboard)/notifications/push-actions";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "جهاز";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, br].filter(Boolean).join(" · ");
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export default function PushControl() {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const key = await pushPublicKey();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      const j = sub.toJSON();
      const r = await savePushSubscription({ endpoint: j.endpoint, keys: j.keys, device: deviceName() });
      if (!r.ok) { await sub.unsubscribe().catch(() => {}); setMsg({ ok: false, text: r.error ?? "تعذّر التفعيل" }); return; }
      setState("on");
      setMsg({ ok: true, text: "فُعّلت إشعارات الجوال على هذا الجهاز." });
    } catch {
      setMsg({ ok: false, text: "تعذّر تفعيل الإشعارات على هذا الجهاز. حاول مرة أخرى." });
    }
  });

  const disable = () => start(async () => {
    setMsg(null);
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe().catch(() => {}); }
    setState("off");
    setMsg({ ok: true, text: "أُوقفت إشعارات الجوال على هذا الجهاز." });
  });

  const test = () => start(async () => {
    const r = await sendTestPush();
    setMsg({ ok: r.ok, text: r.message });
  });

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${state === "on" ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}>
          {state === "on" ? <BellRing size={20} aria-hidden="true" /> : <BellOff size={20} aria-hidden="true" />}
        </span>
        <div className="min-w-0 text-sm leading-6">
          <div className="font-semibold">
            {state === "loading" && "جارٍ التحقق من هذا الجهاز…"}
            {state === "on" && "الإشعارات مفعّلة على هذا الجهاز"}
            {state === "off" && "الإشعارات غير مفعّلة على هذا الجهاز"}
            {state === "denied" && "الإشعارات محظورة لهذا الموقع"}
            {state === "unsupported" && "هذا المتصفح لا يدعم إشعارات الجوال"}
            {state === "ios-install" && "ثبّت التطبيق أولاً لتفعيل الإشعارات"}
          </div>
          <p className="text-neutral-600">
            {state === "on" && "ستصلك إشعارات المنصة على هذا الجهاز ولو كان التطبيق مغلقاً."}
            {state === "off" && "فعّلها ليصلك إشعار على الجوال عند إسناد معاملة إليك أو اقتراب موعد أو وصول رسالة."}
            {state === "denied" && "اسمح بالإشعارات من إعدادات المتصفح أو الجهاز لهذا الموقع، ثم أعد فتح الصفحة."}
            {state === "unsupported" && "استخدم Chrome على أندرويد، أو التطبيق المثبّت على آيفون (iOS 16.4 أو أحدث)."}
            {state === "ios-install" && <>على آيفون تعمل الإشعارات من التطبيق المثبّت فقط: افتح المنصة في Safari، واضغط زر المشاركة <Smartphone size={14} className="inline" aria-hidden="true" />، ثم «إضافة إلى الشاشة الرئيسية»، وافتحها من الأيقونة.</>}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {state === "off" && <button type="button" className="btn-primary" onClick={enable} disabled={pending}><BellRing size={16} aria-hidden="true" /> {pending ? "جارٍ التفعيل…" : "تفعيل الإشعارات"}</button>}
        {state === "on" && <>
          <button type="button" className="btn-primary" onClick={test} disabled={pending}><Send size={16} aria-hidden="true" /> إرسال إشعار تجريبي</button>
          <button type="button" className="btn-secondary" onClick={disable} disabled={pending}><BellOff size={16} aria-hidden="true" /> إيقاف على هذا الجهاز</button>
        </>}
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
