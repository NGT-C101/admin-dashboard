"use client";

import Image from "next/image";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Eye, EyeOff, Handshake, KeyRound, Lock, LogIn, Rocket, ShieldCheck, TrendingUp, User } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { GREETING, dayPart } from "@/lib/greeting";
import ShineLogo from "@/components/ui/ShineLogo";
import { login } from "./actions";

const FEATURES = [
  { icon: Handshake, label: "شريكك الدائم" },
  { icon: TrendingUp, label: "تسهيل أعمالك" },
  { icon: ShieldCheck, label: "الالتزام بالأنظمة" },
  { icon: Rocket, label: "نمو أكبر" },
];

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  const [expired, setExpired] = useState(false);
  const [hello, setHello] = useState<string | null>(null); // تحية حسب وقت الجهاز (بعد التحميل حتى لا يختلف الرسم الأول)
  useEffect(() => { setHello(GREETING[dayPart(new Date().getHours())]); }, []);
  const step2 = !!state?.need2fa; // كلمة المرور صحيحة — يبقى البريد وكلمة المرور في النموذج مخفيين ويُطلب الرمز
  // ‎?expired=1: انتهت الجلسة لأن كلمة المرور تغيّرت أو أُنهيت الجلسات من جهاز آخر
  useEffect(() => { setExpired(new URLSearchParams(window.location.search).has("expired")); }, []);

  return (
    <main className="relative min-h-screen overflow-hidden bg-navy-950 text-white">
      {/* الخلفية: ليل كحلي بإضاءة ذهبية خلف معالم المملكة */}
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(900px_600px_at_30%_45%,rgba(212,165,72,0.16),transparent_65%),radial-gradient(1100px_640px_at_80%_-10%,rgba(38,62,104,0.55),transparent_62%),linear-gradient(180deg,var(--id-navy-850),var(--id-navy-950))]" />
      {/* أفق الرياض أسفل الصفحة */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BRAND.skyline} alt="" aria-hidden="true" className="ng-skyline lg-drift pointer-events-none absolute inset-x-0 bottom-0 h-[38vh] w-full object-cover object-bottom opacity-45" />

      <div className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-4 py-10 lg:grid-cols-[440px_1fr] lg:px-10">
        {/* بطاقة الدخول الزجاجية */}
        <form
          onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => action(d)); }}
          className="ng-pearl lg-card relative w-full max-w-md justify-self-center overflow-hidden rounded-3xl p-8 text-ink sm:p-10 lg:justify-self-start"
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <Image src={BRAND.landmarks} alt="" width={1080} height={705} priority className="-mt-2 mb-1 h-auto w-56 lg:hidden" />
            <ShineLogo src={BRAND.logoOnLight} alt={BRAND.short} width={180} height={100} priority className="h-20" glow="rgba(177,3,2,0.35)" />
            <p className="text-sm font-semibold text-navy-800">{BRAND.tagline}</p>
            <p className="font-display text-lg font-bold lg:hidden"><span className="slogan-live on-light">{BRAND.slogan}</span></p>
          </div>

          <div className="mt-6 text-center">
            <h1 className="text-3xl font-extrabold">{step2 ? "التحقق بخطوتين" : "تسجيل الدخول"}</h1>
            <div className="mx-auto mt-3 h-0.5 w-40 bg-gradient-to-l from-transparent via-gold-500 to-transparent" />
            <p className="mt-3 text-sm text-neutral-600">
              {step2 ? "أدخل الرمز المكوّن من 6 أرقام الظاهر في تطبيق المصادقة على جوالك." : <>{hello && <b className="lg-hello me-1 text-navy-800">{hello}!</b>}أهلاً بك مجدداً، يرجى إدخال بيانات حسابك.</>}
            </p>
          </div>

          {step2 && (
            <div className="mt-7 space-y-2">
              <label className="block">
                <span className="sr-only">رمز التحقق</span>
                <span className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 shadow-sm focus-within:border-gold-500 focus-within:ring-3 focus-within:ring-gold-500/25">
                  <KeyRound size={18} className="shrink-0 text-navy-700" aria-hidden="true" />
                  <input key="code" name="code" required autoFocus dir="ltr" inputMode="text" autoComplete="one-time-code" maxLength={20} placeholder="000000"
                    className="min-h-13 w-full bg-transparent text-center font-mono text-2xl tracking-[0.4em] outline-none placeholder:text-neutral-300" />
                </span>
              </label>
              <p className="text-xs leading-relaxed text-neutral-600">فقدت جوالك؟ أدخل أحد الرموز الاحتياطية التي حفظتها عند التفعيل (مثل ABCD-EFGH)، أو تواصل مع مدير النظام.</p>
            </div>
          )}

          <div className={step2 ? "hidden" : "mt-7 space-y-4"}>
            <label className="block">
              <span className="sr-only">البريد الإلكتروني</span>
              <span className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 shadow-sm focus-within:border-gold-500 focus-within:ring-3 focus-within:ring-gold-500/25">
                <User size={18} className="shrink-0 text-navy-700" aria-hidden="true" />
                <input name="email" type="email" required dir="ltr" autoComplete="email" placeholder="البريد الإلكتروني"
                  className="min-h-13 w-full bg-transparent text-right text-[15px] outline-none placeholder:text-neutral-500" />
              </span>
            </label>
            <label className="block">
              <span className="sr-only">كلمة المرور</span>
              <span className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 shadow-sm focus-within:border-gold-500 focus-within:ring-3 focus-within:ring-gold-500/25">
                <Lock size={18} className="shrink-0 text-navy-700" aria-hidden="true" />
                <input name="password" type={show ? "text" : "password"} required dir="ltr" autoComplete="current-password" placeholder="كلمة المرور"
                  className="min-h-13 w-full bg-transparent text-right text-[15px] outline-none placeholder:text-neutral-500" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100">
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
          </div>

          {state?.error ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{state.error}</p>
            : expired && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">انتهت جلستك. يرجى تسجيل الدخول مرة أخرى.</p>}

          <button disabled={pending} className="ng-btn-gold mt-6 min-h-13 w-full rounded-2xl text-base">
            <LogIn size={18} /> {pending ? "جارٍ التحقق..." : step2 ? "تحقق ودخول" : "دخول"}
          </button>

          <p className="mt-5 text-center text-xs leading-relaxed text-neutral-600">
            نسيت كلمة المرور؟ يرجى التواصل مع مدير النظام لتعيين كلمة مرور مؤقتة.
          </p>
          <p className="mt-4 flex items-center justify-center gap-1.5 border-t border-neutral-200 pt-4 text-xs font-semibold text-navy-800">
            <ShieldCheck size={15} className="text-gold-600" aria-hidden="true" /> بياناتك آمنة ومحمية
          </p>
        </form>

        {/* رسالة الترحيب */}
        <section className="hidden flex-col items-center gap-6 text-center lg:flex">
          <div className="relative w-full max-w-xl">
            <div aria-hidden="true" className="absolute inset-x-10 bottom-0 top-1/4 rounded-full bg-gold-400/20 blur-3xl" />
            <Image src={BRAND.landmarks} alt="معالم المملكة العربية السعودية" width={1080} height={705} priority sizes="576px" className="lg-float relative h-auto w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.45)]" />
          </div>
          <div className="space-y-2">
            <p className="font-display text-4xl font-bold">مرحباً بك في</p>
            <p className="font-display text-7xl font-extrabold leading-snug text-gold-gradient drop-shadow">منصة NGT</p>
            <p className="font-display text-3xl font-bold"><span className="slogan-live">{BRAND.slogan}</span></p>
            <div className="mx-auto mt-4 h-0.5 w-48 bg-gradient-to-l from-transparent via-gold-400 to-transparent" />
          </div>
          <ul className="mt-6 grid grid-cols-4 gap-3">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="lg-feat flex w-28 flex-col items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-2 py-4 backdrop-blur-md">
                <Icon size={30} className="text-gold-400" aria-hidden="true" />
                <span className="text-sm font-semibold">{label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-navy-100">{BRAND.company}</p>
        </section>
      </div>
    </main>
  );
}
