"use client";

// ساعة حية لشاشة المكتب + تحديث الصفحة كل دقيقة
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function Clock() {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    const r = setInterval(() => router.refresh(), 60_000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [router]);
  if (!now) return <div className="h-24" />;
  const tz = { timeZone: "Asia/Riyadh" } as const;
  return (
    <div className="text-left">
      <div className="font-mono text-6xl font-bold tabular-nums" dir="ltr">{now.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" })}</div>
      <div className="mt-1 text-xl text-white/80">{now.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { ...tz, weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
      <div className="text-lg text-gold-300">{now.toLocaleDateString("ar-SA-u-ca-islamic-umalqura-nu-latn", { ...tz, day: "numeric", month: "long", year: "numeric" })}</div>
    </div>
  );
}
