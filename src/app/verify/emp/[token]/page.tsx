import type { Metadata } from "next";
import Image from "next/image";
import { BadgeCheck, CircleX } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { initials } from "@/lib/hr";

export const metadata: Metadata = { title: "التحقق من بطاقة موظف", robots: { index: false, follow: false } };

// صفحة عامة يفتحها رمز QR على بطاقة الموظف: الاسم والمسمى والصورة وحالة العمل فقط
export default async function VerifyEmployee({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[a-f0-9]{24}$/.test(token);
  const [e, p] = await Promise.all([
    valid ? db.employee.findUnique({ where: { cardToken: token }, select: { number: true, fullName: true, fullNameEn: true, jobTitle: true, status: true, photoKey: true } }) : null,
    getCompanyProfile(),
  ]);
  const ok = !!e && e.status !== "TERMINATED";
  const company = p.legalName || BRAND.company;
  return (
    <main className="min-h-screen bg-navy-950 px-4 py-10">
      <div className="mx-auto max-w-sm space-y-6">
        <div className="flex justify-center"><Image src={BRAND.logoOnDark} alt={BRAND.short} width={160} height={89} className="h-auto w-32" /></div>
        <div className="space-y-5 rounded-2xl bg-white p-6 text-center shadow-lg">
          {ok ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-right text-emerald-800">
              <BadgeCheck size={32} className="shrink-0" />
              <div><p className="text-lg font-bold">بطاقة صحيحة</p><p className="text-sm">الموظف على رأس العمل لدى {company}</p></div>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-rose-50 p-4 text-right text-rose-800">
              <CircleX size={32} className="shrink-0" />
              <div><p className="text-lg font-bold">{e ? "البطاقة غير سارية" : "بطاقة غير معروفة"}</p><p className="text-sm">{e ? "انتهت خدمة حامل هذه البطاقة" : "لم يتم العثور على البطاقة، أو أُعيد إصدارها"}</p></div>
            </div>
          )}
          {e && (
            <div className="space-y-2">
              {e.photoKey
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`/verify/emp/${token}/photo`} alt={e.fullName} className="mx-auto size-32 rounded-2xl object-cover ring-4 ring-gold-500/60" />
                : <div className="mx-auto flex size-32 items-center justify-center rounded-2xl bg-gradient-to-br from-[#c9b38a] to-[#8a6d3b] text-4xl font-bold text-white">{initials(e.fullName)}</div>}
              <p className="text-xl font-bold text-navy-900">{e.fullName}</p>
              {e.fullNameEn && <p className="text-sm text-neutral-500" dir="ltr">{e.fullNameEn}</p>}
              <p className="text-neutral-700">{e.jobTitle}</p>
              <p dir="ltr" className="font-bold text-navy-800">EMP-{String(e.number).padStart(4, "0")}</p>
            </div>
          )}
        </div>
        <p className="text-center text-xs text-navy-200">صفحة تحقق رسمية من {company}. لا تعرض بيانات شخصية أخرى.</p>
      </div>
    </main>
  );
}
