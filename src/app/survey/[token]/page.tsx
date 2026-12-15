// صفحة عامة: استبيان رضا العميل (بدون تسجيل دخول) — تُفتح من رابط واتساب، وتُقبل إجابة واحدة فقط
import Image from "next/image";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import PublicSurveyForm from "@/components/pr/PublicSurveyForm";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";

export const metadata = { title: "استبيان رضا العملاء", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PublicSurvey({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = /^[a-f0-9]{32}$/.test(token)
    ? await db.survey.findUnique({
      where: { token },
      select: { status: true, expiresAt: true, client: { select: { name: true } }, company: { select: { name: true } }, transaction: { select: { title: true, number: true } } },
    })
    : null;
  const company = BRAND.company;
  const state = !s || s.status === "CANCELLED" ? "invalid" : s.status === "ANSWERED" ? "answered" : s.expiresAt < new Date() ? "expired" : "open";

  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d1a3d] px-5 py-4 text-[#e7cf95]">
          <div>
            <b className="font-display text-lg">استبيان رضا العملاء</b>
            <p className="text-xs text-white/80">{company}</p>
          </div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        <div className="p-5 sm:p-6">
          {state === "open" && s && (
            <>
              <p className="mb-1 text-sm">عميلنا العزيز <b>{s.client.name}</b>،</p>
              <p className="mb-5 text-sm text-neutral-600">
                {s.transaction
                  ? <>نشكر ثقتكم بنا في إنجاز معاملة «{s.transaction.title}» <bdi dir="ltr">({txNumber(s.transaction.number)})</bdi>{s.company ? ` الخاصة بـ ${s.company.name}` : ""}. </>
                  : <>نشكر ثقتكم بنا. </>}
                يسعدنا معرفة رأيكم في خدماتنا، ولن يستغرق ذلك أكثر من دقيقة.
              </p>
              <PublicSurveyForm token={token} />
            </>
          )}
          {state === "answered" && (
            <p className="flex items-center gap-2 py-6 font-bold text-emerald-700"><CheckCircle2 size={22} /> تم استلام تقييمكم مسبقاً، شكراً لكم.</p>
          )}
          {state === "expired" && (
            <p className="flex items-center gap-2 py-6 font-bold text-amber-700"><Clock size={22} /> انتهت صلاحية هذا الرابط. يسعدنا تواصلكم معنا مباشرة.</p>
          )}
          {state === "invalid" && (
            <p className="flex items-center gap-2 py-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح.</p>
          )}
        </div>
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan} · تُستخدم إجاباتكم لتحسين الخدمة فقط</p>
      </div>
    </main>
  );
}
