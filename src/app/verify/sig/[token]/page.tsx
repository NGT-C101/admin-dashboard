// صفحة عامة للتحقق من توقيع إلكتروني (من رمز QR على النسخة المطبوعة) — لا تعرض صورة التوقيع
import Image from "next/image";
import { BadgeCheck, XCircle } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { SIGNATURE_KIND_LABELS, sigNumber } from "@/lib/signature";

export const metadata = { title: "التحقق من توقيع", robots: { index: false } };

export default async function VerifySignature({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = /^[a-f0-9]{24}$/.test(token) ? await db.signature.findUnique({ where: { token } }) : null;
  return (
    <main className="grid min-h-screen place-items-center bg-[#eef2f1] px-4 py-10 text-ink">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#1f4b49] px-6 py-4 text-[#e7cf95]">
          <b className="font-display">التحقق من توقيع إلكتروني</b>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={72} height={40} className="h-8 w-auto" />
        </div>
        {s ? (
          <div className="space-y-3 p-6 text-sm">
            <p className="flex items-center gap-2 text-base font-bold text-emerald-700"><BadgeCheck size={22} /> توقيع صحيح ومسجّل في منصة {BRAND.short}</p>
            <dl className="grid gap-2">
              <div><dt className="inline text-neutral-500">رقم السجل: </dt><dd className="inline" dir="ltr">{sigNumber(s.number)}</dd></div>
              <div><dt className="inline text-neutral-500">الموقّع: </dt><dd className="inline font-semibold">{s.signerName}</dd></div>
              <div><dt className="inline text-neutral-500">نوع الإقرار: </dt><dd className="inline">{SIGNATURE_KIND_LABELS[s.kind]}</dd></div>
              <div><dt className="inline text-neutral-500">الموضوع: </dt><dd className="inline">{s.title}</dd></div>
              <div><dt className="inline text-neutral-500">وقت التوقيع: </dt><dd className="inline">{formatDateTime(s.createdAt)}</dd></div>
              <div><dt className="text-neutral-500">بصمة نص الإقرار (SHA-256):</dt><dd className="break-all font-mono text-[11px] text-neutral-600" dir="ltr">{s.textHash}</dd></div>
            </dl>
            <p className="text-xs text-neutral-500">للتحقق من أن النص المطبوع لم يُعدّل، يُطابق مع النسخة المحفوظة في المنصة عبر الموارد البشرية.</p>
          </div>
        ) : (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> لا يوجد توقيع بهذا الرمز</p>
        )}
      </div>
    </main>
  );
}
