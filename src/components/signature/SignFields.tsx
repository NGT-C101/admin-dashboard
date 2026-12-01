// حقول التوقيع داخل نموذج أي إقرار: معاينة توقيعي + كلمة المرور للاعتماد
import Link from "next/link";
import { PenLine } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { SIG_PASSWORD_FIELD } from "@/lib/signature";

export default async function SignFields() {
  const me = await getCurrentUser();
  const u = me ? await db.user.findUnique({ where: { id: me.id }, select: { signatureKey: true, signatureUpdatedAt: true } }) : null;
  if (!u?.signatureKey) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        هذا الإقرار يحتاج توقيعك الإلكتروني. <Link href="/me#signature" className="font-semibold underline"><PenLine size={14} className="inline" /> ارسم توقيعك أولاً من «خدماتي»</Link> ثم ارجع لهذه الصفحة.
      </div>
    );
  }
  return (
    <div className="grid items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:grid-cols-[auto_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/signature/me?v=${u.signatureUpdatedAt?.getTime() ?? 0}`} alt="توقيعي" className="h-16 w-40 rounded-lg border border-neutral-200 bg-white object-contain" />
      <label className="block space-y-1">
        <span className="text-sm text-neutral-700">أدخل كلمة المرور لاعتماد توقيعك على الإقرار أعلاه *</span>
        <input name={SIG_PASSWORD_FIELD} type="password" required autoComplete="current-password" dir="ltr" className="input max-w-xs" />
        <span className="block text-xs text-neutral-500">يُسجَّل مع التوقيع: الوقت والجهاز وبصمة نص الإقرار ورمز تحقق.</span>
      </label>
    </div>
  );
}
