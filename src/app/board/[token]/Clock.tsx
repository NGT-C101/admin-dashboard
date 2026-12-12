"use client";

// الساعة الحية + تحديث بيانات الشاشة كل دقيقة + عدّاد الصلاة القادمة
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Prayer = { key: string; name: string; at: string };
const tz = { timeZone: "Asia/Riyadh" } as const;
const hm = (d: Date) => d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" });

export default function Clock({ prayers }: { prayers: { today: Prayer[]; tomorrowFajr: string } | null }) {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    const r = setInterval(() => router.refresh(), 60_000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [router]);
  if (!now) return <div className="h-28" />;

  let next: { name: string; at: Date } | null = null;
  if (prayers) {
    const p = prayers.today.filter((x) => x.key !== "sunrise").find((x) => new Date(x.at) > now);
    next = p ? { name: p.name, at: new Date(p.at) } : { name: "الفجر", at: new Date(prayers.tomorrowFajr) };
  }
  const left = next ? Math.max(0, Math.floor((next.at.getTime() - now.getTime()) / 1000)) : 0;
  const cd = `${String(Math.floor(left / 3600)).padStart(2, "0")}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  return (
    <div className="flex items-stretch gap-6">
      {prayers && next && (
        <div className="hidden min-w-0 flex-col justify-center rounded-2xl bg-white/[0.06] px-5 py-3 ring-1 ring-white/10 md:flex">
          <div className="text-base text-white/60">الصلاة القادمة</div>
          <div className="flex items-baseline gap-3"><span className="text-2xl font-bold text-gold-300">{next.name}</span><span className="text-xl tabular-nums">{hm(next.at)}</span></div>
          <div className="font-mono text-lg tabular-nums text-white/80" dir="ltr">− {cd}</div>
          <div className="mt-2 flex gap-3 text-sm text-white/55">
            {prayers.today.filter((x) => x.key !== "sunrise").map((x) => (
              <span key={x.key} className={x.name === next!.name && new Date(x.at) > now ? "font-semibold text-white" : ""}>{x.name} <span className="tabular-nums">{hm(new Date(x.at))}</span></span>
            ))}
          </div>
        </div>
      )}
      <div className="text-left">
        <div className="font-mono text-7xl font-bold tabular-nums leading-none" dir="ltr">{hm(now)}<span className="text-3xl text-white/50">:{String(now.getSeconds()).padStart(2, "0")}</span></div>
        <div className="mt-2 text-xl text-white/80">{now.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { ...tz, weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        <div className="text-lg text-gold-300">{now.toLocaleDateString("ar-SA-u-ca-islamic-umalqura-nu-latn", { ...tz, day: "numeric", month: "long", year: "numeric" })}</div>
      </div>
    </div>
  );
}
