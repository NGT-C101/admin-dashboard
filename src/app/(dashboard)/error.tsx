"use client";

// خطأ غير متوقع داخل صفحة: رسالة عربية واضحة وإعادة محاولة، مع رمز يساعد الدعم الفني في تتبع الخطأ
import Link from "next/link";
import { useEffect } from "react";
import { Home, RotateCcw } from "lucide-react";
import Illustration from "@/components/vis/Illustration";
import { BRAND } from "@/lib/brand";
import { reportClientError } from "@/components/ease/ErrorWatch";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); if (!error.digest) reportClientError(error.message || "Render error", error.stack); }, [error]);
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <section role="alert" className="shell-dark relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 p-8 text-center shadow-2xl shadow-black/40">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(420px_220px_at_50%_0%,rgba(224,102,75,0.22),transparent_70%),linear-gradient(to_bottom,var(--color-navy-800),var(--color-navy-950))]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.skyline} alt="" aria-hidden="true" className="err-sky pointer-events-none absolute inset-x-0 bottom-0 h-2/5 w-full object-cover object-bottom opacity-20" />
        <div className="relative space-y-4">
          <Illustration kind="error" className="mx-auto h-36 w-auto" />
          <h1 className="text-2xl font-bold text-white">تعذّر عرض هذه الصفحة</h1>
          <p className="text-navy-100">حدث خطأ غير متوقع. يمكنك إعادة المحاولة، وإن تكرر الخطأ فأبلغ الدعم الفني بالرمز أدناه.</p>
          {error.digest && <p className="text-xs text-navy-300">رمز الخطأ: <bdi dir="ltr" className="font-mono">{error.digest}</bdi></p>}
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button type="button" onClick={reset} className="btn-primary"><RotateCcw size={16} aria-hidden="true" /> إعادة المحاولة</button>
            <Link href="/" className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20"><Home size={16} aria-hidden="true" /> الصفحة الرئيسية</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
